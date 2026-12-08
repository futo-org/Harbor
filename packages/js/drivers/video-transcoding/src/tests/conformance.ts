/**
 * Cross-platform transcode conformance tests. Each platform's test runner transcodes every GIF, and
 * outputs an MP4 to `<OUTPUT_DIR>/<platform>/<fixture>.mp4` and thumbnail to
 * `<OUTPUT_DIR>/<platform>/<fixture>.png`. We then use ffmpeg to check the MP4 frames against GIF
 * frames. Run using `pnpm test:conformance`, and set the output directory using environment
 * variable `$CONFORMANCE_OUTPUT_DIR` (the default is `conformance-output`).
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { FIXTURES, type FixtureName, fixtureUrl } from './fixtures/index.ts';

/** Mean color value difference allowed, in absolute value, between input and output frames. */
const MAX_MEAN_DIFF = 8;
/** Allowed difference between expected and actual timestamps and durations, in seconds. */
const TIME_TOLERANCE_SECONDS = 0.01;

const OUTPUT_DIR =
  process.env.CONFORMANCE_OUTPUT_DIR ??
  fileURLToPath(new URL('../../conformance-output', import.meta.url).href);

type RgbaImage = {
  width: number;
  height: number;
  data: Uint8Array;
};

const execFileAsync = promisify(execFile);

async function run_command(
  command: string,
  args: string[],
): Promise<{ stdout: Buffer; stderr: string }> {
  const { stdout, stderr } = await execFileAsync(command, args, {
    encoding: 'buffer',
    maxBuffer: 1024 * 1024 * 1024,
  });
  return { stdout, stderr: stderr.toString() };
}

type Probe = {
  format: {
    format_name: string;
    duration: string;
    tags?: { major_brand?: string };
  };
  streams: {
    codec_name: string;
    profile?: string;
    width: number;
    height: number;
  }[];
  packets: { pts_time: string; flags: string }[];
};

async function probe(path: string): Promise<Probe> {
  const { stdout } = await run_command('ffprobe', [
    '-v',
    'error',
    '-of',
    'json',
    '-select_streams',
    'v:0',
    '-show_format',
    '-show_streams',
    '-show_packets',
    path,
  ]);
  return JSON.parse(stdout.toString()) as Probe;
}

/** Decodes every frame to RGBA buffers using ffmpeg. */
async function decodeFrames(path: string): Promise<RgbaImage[]> {
  const [stream] = (await probe(path)).streams;
  assert.ok(stream, `${path} has no video stream.`);
  const { width, height } = stream;

  const { stdout, stderr } = await run_command('ffmpeg', [
    '-v',
    'error',
    '-xerror',
    '-i',
    path,
    '-fps_mode',
    'passthrough',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    'pipe:1',
  ]);
  assert.equal(stderr, '', `ffmpeg reported errors decoding ${path}.`);

  const frameBytes = width * height * 4;
  assert.equal(stdout.length % frameBytes, 0);
  const frames: RgbaImage[] = [];
  for (let offset = 0; offset < stdout.length; offset += frameBytes) {
    frames.push({
      width,
      height,
      data: stdout.subarray(offset, offset + frameBytes),
    });
  }
  return frames;
}

/** Composites transparent alpha values onto black, matching the transcoder spec. */
function flattenOnBlack(image: RgbaImage): RgbaImage {
  const data = new Uint8Array(image.data.length);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = (image.data[i + 3] ?? 0) / 255;
    data[i] = Math.round((image.data[i] ?? 0) * alpha);
    data[i + 1] = Math.round((image.data[i + 1] ?? 0) * alpha);
    data[i + 2] = Math.round((image.data[i + 2] ?? 0) * alpha);
    data[i + 3] = 255;
  }
  return { width: image.width, height: image.height, data };
}

/** Mean difference, absolute value, when comparing RGB channels. */
function meanDiff(a: RgbaImage, b: RgbaImage): number {
  assert.equal(a.width, b.width, 'Image widths differ.');
  assert.equal(a.height, b.height, 'Image heights differ.');
  let total = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    total += Math.abs((a.data[i] ?? 0) - (b.data[i] ?? 0));
    total += Math.abs((a.data[i + 1] ?? 0) - (b.data[i + 1] ?? 0));
    total += Math.abs((a.data[i + 2] ?? 0) - (b.data[i + 2] ?? 0));
  }
  return total / (a.width * a.height * 3);
}

function assertNear(actual: number, expected: number, message: string): void {
  assert.ok(
    Math.abs(actual - expected) <= TIME_TOLERANCE_SECONDS,
    `${message}: expected ${expected}, got ${actual}.`,
  );
}

/** Checks one platform's output for one test fixture GIF. */
async function checkOutput(platform: string, name: FixtureName): Promise<void> {
  const fixture = FIXTURES[name];
  const videoPath = join(OUTPUT_DIR, platform, `${name}.mp4`);
  const thumbnailPath = join(OUTPUT_DIR, platform, `${name}.png`);
  assert.ok(existsSync(videoPath), `Missing ${videoPath}.`);
  assert.ok(existsSync(thumbnailPath), `Missing ${thumbnailPath}.`);

  const startTimes: number[] = [];
  let currentTime = 0;
  for (const frametimeMs of fixture.frametimesMs) {
    startTimes.push(currentTime / 1000);
    currentTime += frametimeMs;
  }

  // Check container and codec
  const info = await probe(videoPath);
  assert.match(info.format.format_name, /mp4/);
  assert.notEqual(
    info.format.tags?.major_brand,
    'qt  ',
    'The output is a QuickTime file, not an MP4.',
  );
  assert.equal(info.streams[0]?.codec_name, 'h264');
  assert.equal(info.streams[0]?.profile, 'Constrained Baseline');
  assertNear(Number(info.format.duration), currentTime / 1000, 'Duration');

  // Check frame timing
  assert.equal(info.packets.length, fixture.frameCount, 'Frame count');
  assert.match(
    info.packets[0]?.flags ?? '',
    /K/,
    'The first frame must be a keyframe.',
  );
  info.packets.forEach((packet, i) => {
    assertNear(
      Number(packet.pts_time),
      startTimes[i] ?? Number.NaN,
      `Frame ${i} timestamp`,
    );
  });

  // Check frame difference
  const sources = (
    await decodeFrames(fileURLToPath(fixtureUrl(name).href))
  ).map(flattenOnBlack);
  const outputs = await decodeFrames(videoPath);
  assert.equal(sources.length, fixture.frameCount, 'Decoded source frames');
  assert.equal(outputs.length, fixture.frameCount, 'Decoded output frames');
  outputs.forEach((output, i) => {
    const source = sources[i];
    assert.ok(source);
    assert.equal(output.width, fixture.width, `Frame ${i} width`);
    assert.equal(output.height, fixture.height, `Frame ${i} height`);
    const diff = meanDiff(source, output);
    assert.ok(
      diff <= MAX_MEAN_DIFF,
      `Frame ${i} differs from the source by ${diff.toFixed(2)} on average (the maximum allowed difference is ${MAX_MEAN_DIFF}).`,
    );
  });

  // Check thumbnail difference
  const thumbnailInfo = await probe(thumbnailPath);
  assert.equal(thumbnailInfo.streams[0]?.codec_name, 'png');
  const [thumbnail] = await decodeFrames(thumbnailPath);
  const [firstSource] = sources;
  assert.ok(thumbnail && firstSource);
  const thumbnailDiff = meanDiff(firstSource, thumbnail);
  assert.ok(
    thumbnailDiff <= MAX_MEAN_DIFF,
    `The thumbnail differs from the first frame by ${thumbnailDiff.toFixed(2)} on average (max ${MAX_MEAN_DIFF}).`,
  );
}

const platforms = existsSync(OUTPUT_DIR)
  ? readdirSync(OUTPUT_DIR).filter((entry) =>
      statSync(join(OUTPUT_DIR, entry)).isDirectory(),
    )
  : [];

if (platforms.length === 0) {
  it('finds platform outputs', () => {
    assert.fail(`No platform output directories in ${OUTPUT_DIR}.`);
  });
}

for (const platform of platforms) {
  describe(`transcode conformance (${platform})`, () => {
    for (const name of Object.keys(FIXTURES) as FixtureName[]) {
      it(name, () => checkOutput(platform, name));
    }
  });
}
