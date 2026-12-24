import { TranscodeError, transcode } from '@polycentric/video-transcoding';
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';

import { FIXTURES } from './fixtures';

export type Check = {
  name: string;
  ok: boolean;
  detail: string;
};

/** The runner script waits for this file, then copies the directory it is in. */
const RESULT_FILE = 'result.json';

function describeError(error: unknown): string {
  if (error instanceof TranscodeError) {
    return `${error.code}: ${error.message}`;
  }
  return error instanceof Error ? error.message : String(error);
}

async function fixtureUri(module: number): Promise<string> {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  if (!asset.localUri) {
    throw new Error('The fixture has no local file.');
  }
  return asset.localUri;
}

async function transcodeFixture(
  name: string,
  module: number,
  output: Directory,
): Promise<string> {
  const result = await transcode(await fixtureUri(module));
  const video = new File(result.uri);
  const thumbnail = new File(result.thumbnailUri);
  try {
    await video.copy(new File(output, `${name}.mp4`));
    await thumbnail.copy(new File(output, `${name}.png`));
  } finally {
    video.delete();
    thumbnail.delete();
  }
  return `${result.width}x${result.height}, ${result.frameCount} frames, ${result.durationMs} ms, ${result.byteSize} bytes`;
}

async function expectCode(
  code: string,
  run: () => Promise<unknown>,
): Promise<string> {
  try {
    await run();
  } catch (error) {
    if (error instanceof TranscodeError && error.code === code) {
      return describeError(error);
    }
    throw new Error(`Expected ${code}, got ${describeError(error)}`);
  }
  throw new Error(`Expected ${code}, but the transcode succeeded.`);
}

/**
 * Transcodes every fixture into `<documents>/conformance`, checks that errors keep their code
 * across the native bridge, then writes `result.json` there.
 */
export async function runChecks(
  onCheck: (check: Check) => void,
): Promise<Check[]> {
  const output = new Directory(Paths.document, 'conformance');
  if (output.exists) {
    output.delete();
  }
  output.create();

  const checks: Check[] = [];
  async function check(name: string, run: () => Promise<string>) {
    let result: Check;
    try {
      result = { name, ok: true, detail: await run() };
    } catch (error) {
      result = { name, ok: false, detail: describeError(error) };
    }
    checks.push(result);
    onCheck(result);
  }

  for (const [name, module] of Object.entries(FIXTURES)) {
    await check(`transcodes ${name}`, () =>
      transcodeFixture(name, module, output),
    );
  }

  await check('rejects a file that is not a GIF', async () => {
    const file = new File(Paths.cache, 'not-a-gif.gif');
    if (file.exists) {
      file.delete();
    }
    file.create();
    await file.write('not a gif');
    try {
      return await expectCode('decode-failed', () => transcode(file.uri));
    } finally {
      file.delete();
    }
  });

  await check('rejects a source over the byte limit', async () => {
    const uri = await fixtureUri(FIXTURES['four-colors'] as number);
    return expectCode('source-too-large', () =>
      transcode(uri, { limits: { maxSourceBytes: 100 } }),
    );
  });

  await check('rejects a source over the frame limit', async () => {
    const uri = await fixtureUri(FIXTURES['four-colors'] as number);
    return expectCode('source-too-many-frames', () =>
      transcode(uri, { limits: { maxSourceFrames: 2 } }),
    );
  });

  const resultFile = new File(output, RESULT_FILE);
  resultFile.create();
  await resultFile.write(JSON.stringify({ checks }, null, 2));
  return checks;
}
