import { describe, expect, it, type Mock, vi } from 'vitest';

import { DEFAULT_TRANSCODE_LIMITS } from './limits';
import { createTranscoder } from './transcode';
import type {
  EncodeRequest,
  EncodeResult,
  SourceHeader,
  SourceLimits,
  TranscodeBackend,
} from './types';

type ReadHeaderMock = Mock<TranscodeBackend['readHeader']>;
type EncodeMock = Mock<TranscodeBackend['encode']>;

function fourColorsHeader(): SourceHeader {
  return {
    byteSize: 489,
    canvasWidth: 64,
    canvasHeight: 48,
    frames: [
      { left: 0, top: 0, width: 64, height: 48, delayMs: 100 },
      { left: 0, top: 0, width: 64, height: 48, delayMs: 100 },
      { left: 0, top: 0, width: 64, height: 48, delayMs: 200 },
      { left: 0, top: 0, width: 64, height: 48, delayMs: 100 },
    ],
  };
}

function encodeResult(byteSize: number): EncodeResult {
  return {
    uri: 'blob:video',
    thumbnailUri: 'blob:thumbnail',
    byteSize,
  };
}

function fakeBackend(
  header: SourceHeader = fourColorsHeader(),
  encode: (request: EncodeRequest) => Promise<EncodeResult> = async () =>
    encodeResult(1_000),
): {
  backend: TranscodeBackend;
  readHeader: ReadHeaderMock;
  encode: EncodeMock;
} {
  const readHeader = vi.fn(
    async (_uri: string, _limits: SourceLimits) => header,
  );
  const encodeFn = vi.fn(encode);
  return {
    backend: { readHeader, encode: encodeFn },
    readHeader,
    encode: encodeFn,
  };
}

describe('createTranscoder', () => {
  it('returns metadata and passes the default limits to the backend', async () => {
    const { backend, readHeader, encode } = fakeBackend();
    const transcode = createTranscoder(backend);

    const result = await transcode('blob:source');

    expect(readHeader).toHaveBeenCalledWith(
      'blob:source',
      DEFAULT_TRANSCODE_LIMITS,
    );
    expect(encode).toHaveBeenCalledTimes(1);
    expect(encode.mock.calls[0]?.[0]).toEqual({
      uri: 'blob:source',
      outputWidth: 64,
      outputHeight: 48,
      bitrate: 2_458,
      frames: [
        { sourceFrameIndex: 0, timestampUs: 0, durationUs: 100_000 },
        { sourceFrameIndex: 1, timestampUs: 100_000, durationUs: 100_000 },
        { sourceFrameIndex: 2, timestampUs: 200_000, durationUs: 200_000 },
        { sourceFrameIndex: 3, timestampUs: 400_000, durationUs: 100_000 },
      ],
    });
    expect(result).toEqual({
      uri: 'blob:video',
      thumbnailUri: 'blob:thumbnail',
      width: 64,
      height: 48,
      durationMs: 500,
      frameCount: 4,
      byteSize: 1_000,
    });
  });

  it('retries once at half the bitrate when the output is too large', async () => {
    const first = { ...encodeResult(6_000_000), dispose: vi.fn() };
    const second = { ...encodeResult(4_000_000), dispose: vi.fn() };
    const encode = vi
      .fn<TranscodeBackend['encode']>()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const backend: TranscodeBackend = {
      readHeader: async () => fourColorsHeader(),
      encode,
    };
    const transcode = createTranscoder(backend);

    const result = await transcode('blob:source');

    expect(encode).toHaveBeenCalledTimes(2);
    expect(encode.mock.calls[0]?.[0]?.bitrate).toBe(2_458);
    expect(encode.mock.calls[1]?.[0]?.bitrate).toBe(1_229);
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(second.dispose).not.toHaveBeenCalled();
    expect(result.byteSize).toBe(4_000_000);
  });

  it('rejects the output when the retry is still too large', async () => {
    const first = { ...encodeResult(6_000_000), dispose: vi.fn() };
    const second = { ...encodeResult(6_000_000), dispose: vi.fn() };
    const encode = vi
      .fn<TranscodeBackend['encode']>()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const backend: TranscodeBackend = {
      readHeader: async () => fourColorsHeader(),
      encode,
    };
    const transcode = createTranscoder(backend);

    await expect(transcode('blob:source')).rejects.toMatchObject({
      code: 'output-too-large',
    });
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(second.dispose).toHaveBeenCalledTimes(1);
  });

  it('rejects sources over the pixel limit before encoding', async () => {
    const { backend, encode } = fakeBackend({
      ...fourColorsHeader(),
      canvasWidth: 3000,
      canvasHeight: 2000,
    });
    const transcode = createTranscoder(backend);

    await expect(transcode('blob:source')).rejects.toMatchObject({
      code: 'source-canvas-too-large',
    });
    expect(encode).not.toHaveBeenCalled();
  });

  it('rejects schedules over the output frame limit before encoding', async () => {
    const { backend, encode } = fakeBackend();
    const transcode = createTranscoder(backend);

    await expect(
      transcode('blob:source', { limits: { maxOutputFrames: 3 } }),
    ).rejects.toMatchObject({ code: 'too-many-frames' });
    expect(encode).not.toHaveBeenCalled();
  });

  it('merges partial limits with defaults', async () => {
    const { backend, readHeader, encode } = fakeBackend(undefined, async () =>
      encodeResult(400),
    );
    const transcode = createTranscoder(backend);

    const result = await transcode('blob:source', {
      limits: { maxOutputBytes: 500 },
    });

    expect(readHeader).toHaveBeenCalledWith('blob:source', {
      ...DEFAULT_TRANSCODE_LIMITS,
      maxOutputBytes: 500,
    });
    expect(encode).toHaveBeenCalledTimes(1);
    expect(result.byteSize).toBe(400);
  });

  it('honors an explicit bitrate', async () => {
    const { backend, encode } = fakeBackend();
    const transcode = createTranscoder(backend);

    await transcode('blob:source', { bitrate: 1_234_567 });

    expect(encode.mock.calls[0]?.[0]?.bitrate).toBe(1_234_567);
  });

  it('downscales output resolution within the output pixel budget', async () => {
    const { backend, encode } = fakeBackend({
      ...fourColorsHeader(),
      canvasWidth: 3000,
      canvasHeight: 2000,
    });
    const transcode = createTranscoder(backend);

    await transcode('blob:source', {
      limits: { maxSourcePixels: 10_000_000, maxOutputPixels: 1_000_000 },
    });

    expect(encode.mock.calls[0]?.[0]?.outputWidth).toBe(1224);
    expect(encode.mock.calls[0]?.[0]?.outputHeight).toBe(816);
  });

  it('does not dispose the final result', async () => {
    const dispose = vi.fn();
    const { backend } = fakeBackend(undefined, async () => ({
      ...encodeResult(1_000),
      dispose,
    }));
    const transcode = createTranscoder(backend);

    await transcode('blob:source');

    expect(dispose).not.toHaveBeenCalled();
  });
});
