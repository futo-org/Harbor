import {
  calcBitrate,
  calcOutputResolution,
  DEFAULT_TRANSCODE_LIMITS,
  TranscodeError,
  type TranscodeLimits,
} from './limits';
import { buildFrameSchedule } from './schedule';
import type {
  TranscodeBackend,
  TranscodeOptions,
  TranscodeResult,
} from './types';

export function createTranscoder(
  backend: TranscodeBackend,
): (uri: string, options?: TranscodeOptions) => Promise<TranscodeResult> {
  return async (uri, options = {}) => {
    const limits: TranscodeLimits = {
      ...DEFAULT_TRANSCODE_LIMITS,
      ...options.limits,
    };
    const header = await backend.readHeader(uri, limits);
    const sourcePixels = header.canvasWidth * header.canvasHeight;
    if (sourcePixels > limits.maxSourcePixels) {
      throw new TranscodeError(
        'source-canvas-too-large',
        `The source is ${header.canvasWidth}x${header.canvasHeight} (${sourcePixels} pixels), over the ${limits.maxSourcePixels}-pixel limit.`,
      );
    }

    const { width, height } = calcOutputResolution(
      header.canvasWidth,
      header.canvasHeight,
      limits.maxOutputPixels,
    );
    const frames = buildFrameSchedule(header.frames, limits.maxFps);
    if (frames.length > limits.maxOutputFrames) {
      throw new TranscodeError(
        'too-many-frames',
        `The output has ${frames.length} frames, over the ${limits.maxOutputFrames}-frame limit.`,
      );
    }

    const durationUs = frames.reduce((sum, frame) => sum + frame.durationUs, 0);
    const durationMs = durationUs / 1000;
    const fps =
      durationUs > 0 ? (frames.length * 1_000_000) / durationUs : limits.maxFps;
    let bitrate =
      options.bitrate ?? calcBitrate(width, height, fps, durationUs, limits);

    let result = await backend.encode({
      uri,
      outputWidth: width,
      outputHeight: height,
      bitrate,
      frames,
    });
    if (result.byteSize > limits.maxOutputBytes) {
      result.dispose?.();
      bitrate = Math.floor(bitrate / 2);
      result = await backend.encode({
        uri,
        outputWidth: width,
        outputHeight: height,
        bitrate,
        frames,
      });
      if (result.byteSize > limits.maxOutputBytes) {
        result.dispose?.();
        throw new TranscodeError(
          'output-too-large',
          `The output is ${result.byteSize} bytes, over the ${limits.maxOutputBytes}-byte limit.`,
        );
      }
    }

    return {
      uri: result.uri,
      thumbnailUri: result.thumbnailUri,
      width,
      height,
      durationMs,
      frameCount: frames.length,
      byteSize: result.byteSize,
    };
  };
}
