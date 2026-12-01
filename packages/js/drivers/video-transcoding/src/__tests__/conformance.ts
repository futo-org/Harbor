import { FIXTURES, type FixtureName } from '../__fixtures__/manifest';
import { DEFAULT_TRANSCODE_LIMITS } from '../limits';
import type { TranscodeOptions, TranscodeResult } from '../types';
import {
  expectOpaque,
  MAX_MEAN_ABS_DIFF,
  MAX_PIXEL_FRACTION_OVER_32,
  meanAbsDiff,
  pixelAt,
  pixelFractionOver,
  type RgbaImage,
  SOLID_COLOR_TOLERANCE,
} from './harness';

export type OutputInfo = {
  format: string;
  codec: string | null;
  codecParameterString: string | null;
  displayWidth: number;
  displayHeight: number;
  durationSeconds: number;
  packetTimestamps: number[];
  firstPacketIsKeyframe: boolean;
  decodable: boolean;
  byteSize: number;
};

export type ThumbnailInfo = {
  type: string;
  width: number;
  height: number;
  center: [number, number, number];
};

export type ConformanceAdapter = {
  name: string;
  transcode(uri: string, options?: TranscodeOptions): Promise<TranscodeResult>;
  fixtureUri(name: FixtureName): Promise<string>;
  sourceFrameAt(uri: string, seconds: number): Promise<RgbaImage>;
  outputFrameAt(uri: string, seconds: number): Promise<RgbaImage>;
  outputInfo(uri: string): Promise<OutputInfo>;
  thumbnailInfo(uri: string): Promise<ThumbnailInfo>;
  disposeResult(result: TranscodeResult): void;
};

/** Minimal subset of the Vitest/Jest API the suite needs. */
export type ConformanceTestApi = {
  describe: (name: string, fn: () => void) => void;
  it: (name: string, fn: () => Promise<void> | void) => void;
  expect: (actual: unknown) => {
    toBe(expected: unknown): void;
    toBeCloseTo(expected: number, numDigits?: number): void;
    toBeGreaterThan(expected: number): void;
    toBeGreaterThanOrEqual(expected: number): void;
    toBeLessThanOrEqual(expected: number): void;
    toEqual(expected: unknown): void;
    toHaveLength(expected: number): void;
    rejects: { toMatchObject(expected: object): Promise<unknown> };
  };
};

const FOUR_COLORS: [number, number, number][] = [
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
  [255, 255, 255],
];

function expectColorNear(
  actual: [number, number, number],
  expected: [number, number, number],
): void {
  const distance = Math.max(
    ...actual.map((channel, i) => Math.abs(channel - (expected[i] ?? 0))),
  );
  if (distance > SOLID_COLOR_TOLERANCE) {
    throw new Error(
      `${actual} should be near ${expected} (distance ${distance}).`,
    );
  }
}

function parseAvcCodecString(codec: string | null): {
  profile: number;
  constraints: number;
  level: number;
} {
  const match = codec?.match(
    /^avc1\.([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i,
  );
  if (!match) {
    throw new Error(`${codec} is not an avc1 codec string.`);
  }
  const [profile, constraints, level] = match
    .slice(1)
    .map((hex) => Number.parseInt(hex, 16)) as [number, number, number];
  return { profile, constraints, level };
}

export function defineTranscodeConformance(
  adapter: ConformanceAdapter,
  { describe, expect, it }: ConformanceTestApi,
): void {
  describe(`transcode conformance (${adapter.name})`, () => {
    it('preserves temporal fidelity on a real-world GIF', async () => {
      const name: FixtureName = 'muybridge-race-horse';
      const fixture = FIXTURES[name];

      const uri = await adapter.fixtureUri(name);
      const result = await adapter.transcode(uri, {
        limits: DEFAULT_TRANSCODE_LIMITS,
      });
      try {
        expect(result.width).toBe(fixture.width);
        expect(result.height).toBe(fixture.height);
        expect(result.frameCount).toBe(fixture.frameCount);
        expect(result.durationMs).toBeCloseTo(1500, -1);
        expect(result.byteSize).toBeGreaterThan(0);

        const sources: RgbaImage[] = [];
        const outputs: RgbaImage[] = [];
        for (const seconds of fixture.sampleTimes) {
          const source = await adapter.sourceFrameAt(uri, seconds);
          const output = await adapter.outputFrameAt(result.uri, seconds);
          expect(output.width).toBe(source.width);
          expect(output.height).toBe(source.height);
          expect(meanAbsDiff(source, output)).toBeLessThanOrEqual(
            MAX_MEAN_ABS_DIFF,
          );
          expect(pixelFractionOver(source, output, 32)).toBeLessThanOrEqual(
            MAX_PIXEL_FRACTION_OVER_32,
          );
          expectOpaque(output);
          sources.push(source);
          outputs.push(output);
        }

        const [firstSource, secondSource] = sources;
        const [firstOutput, secondOutput] = outputs;
        if (firstSource && secondSource) {
          expect(
            pixelFractionOver(firstSource, secondSource, 16),
          ).toBeGreaterThanOrEqual(0.02);
        }
        if (firstOutput && secondOutput) {
          expect(
            pixelFractionOver(firstOutput, secondOutput, 16),
          ).toBeGreaterThanOrEqual(0.02);
        }
      } finally {
        adapter.disposeResult(result);
      }
    });

    it('flattens transparency to black and preserves compositing', async () => {
      const name: FixtureName = 'transparent';

      const uri = await adapter.fixtureUri(name);
      const source = await adapter.sourceFrameAt(uri, 0.05);
      expect(pixelAt(source, 0, 0)[3]).toBe(0);
      expect(pixelAt(source, 63, 47)[3]).toBe(0);

      const result = await adapter.transcode(uri);
      try {
        expect(result.width).toBe(64);
        expect(result.height).toBe(48);
        expect(result.durationMs).toBeCloseTo(300, -1);

        for (const seconds of [0.05, 0.2]) {
          const output = await adapter.outputFrameAt(result.uri, seconds);
          for (const [x, y] of [
            [0, 0],
            [63, 47],
          ] as const) {
            const [r, g, b, a] = pixelAt(output, x, y);
            expect(Math.max(r, g, b)).toBeLessThanOrEqual(12);
            expect(a).toBe(255);
          }
        }

        const frame0 = await adapter.outputFrameAt(result.uri, 0.05);
        const blue = pixelAt(frame0, 16, 16);
        expectColorNear([blue[0], blue[1], blue[2]], [0, 0, 255]);

        const frame1 = await adapter.outputFrameAt(result.uri, 0.2);
        const green = pixelAt(frame1, 44, 32);
        expectColorNear([green[0], green[1], green[2]], [0, 255, 0]);
        const blueStillThere = pixelAt(frame1, 16, 16);
        expectColorNear(
          [blueStillThere[0], blueStillThere[1], blueStillThere[2]],
          [0, 0, 255],
        );
      } finally {
        adapter.disposeResult(result);
      }
    });

    it('drives the public module contract', async () => {
      const name: FixtureName = 'four-colors';
      const fixture = FIXTURES[name];

      const uri = await adapter.fixtureUri(name);
      const result = await adapter.transcode(uri, {
        limits: DEFAULT_TRANSCODE_LIMITS,
      });
      try {
        expect(result.width).toBe(fixture.width);
        expect(result.height).toBe(fixture.height);
        expect(result.frameCount).toBe(fixture.frameCount);
        expect(result.durationMs).toBeCloseTo(500, -1);
        expect(result.byteSize).toBeGreaterThan(0);

        const info = await adapter.outputInfo(result.uri);
        expect(info.format).toBe('mp4');
        expect(info.codec).toBe('avc');
        expect(info.displayWidth).toBe(fixture.width);
        expect(info.displayHeight).toBe(fixture.height);
        expect(info.durationSeconds).toBeCloseTo(0.5, 2);
        expect(info.packetTimestamps).toEqual([0, 0.1, 0.2, 0.4]);
        expect(info.packetTimestamps).toHaveLength(result.frameCount);
        expect(info.firstPacketIsKeyframe).toBe(true);
        expect(info.decodable).toBe(true);
        expect(info.byteSize).toBe(result.byteSize);

        const codec = parseAvcCodecString(info.codecParameterString);
        expect(codec.profile).toBe(0x42);
        expect(codec.constraints & 0x40).toBe(0x40);

        for (let i = 0; i < fixture.sampleTimes.length; i++) {
          const seconds = fixture.sampleTimes[i] ?? 0;
          const output = await adapter.outputFrameAt(result.uri, seconds);
          const center = pixelAt(
            output,
            Math.floor(output.width / 2),
            Math.floor(output.height / 2),
          );
          expectColorNear(
            [center[0], center[1], center[2]],
            FOUR_COLORS[i] ?? [0, 0, 0],
          );
        }

        const thumbnail = await adapter.thumbnailInfo(result.thumbnailUri);
        expect(thumbnail.type).toBe('image/png');
        expect(thumbnail.width).toBe(fixture.width);
        expect(thumbnail.height).toBe(fixture.height);
        expectColorNear(thumbnail.center, FOUR_COLORS[0] ?? [0, 0, 0]);
      } finally {
        adapter.disposeResult(result);
      }
    });

    it('enforces source and output limits', async () => {
      const uri = await adapter.fixtureUri('four-colors');

      await expect(
        adapter.transcode(uri, { limits: { maxSourceFrames: 1 } }),
      ).rejects.toMatchObject({ code: 'source-too-many-frames' });

      await expect(
        adapter.transcode(uri, { limits: { maxSourceBytes: 1 } }),
      ).rejects.toMatchObject({ code: 'source-too-large' });

      await expect(
        adapter.transcode(uri, { limits: { maxOutputBytes: 1 } }),
      ).rejects.toMatchObject({ code: 'output-too-large' });
    });

    it('can transcode the same fixture after disposal', async () => {
      const uri = await adapter.fixtureUri('four-colors');
      const first = await adapter.transcode(uri);
      adapter.disposeResult(first);
      const second = await adapter.transcode(uri);
      try {
        expect(second.byteSize).toBeGreaterThan(0);
      } finally {
        adapter.disposeResult(second);
      }
    });
  });
}
