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
import { isPositiveReal } from './utils';

/**
 * Default for `TranscodeOptions.expectedBitsPerPixelPerFrame` when transcoding common GIFs. This is
 * a best guess until we have real data from the Harbor app to tune it against.
 */
const DEFAULT_EXPECTED_BITS_PER_PIXEL_PER_FRAME = 0.1;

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

    const durationMicroseconds = frames.reduce(
      (sum, frame) => sum + frame.durationMicroseconds,
      0,
    );
    const durationMs = durationMicroseconds / 1000;
    const fps = isPositiveReal(durationMicroseconds)
      ? (frames.length * 1_000_000) / durationMicroseconds
      : limits.maxFps;
    let bitrate =
      options.bitrate ??
      calcBitrate(
        width,
        height,
        fps,
        durationMicroseconds,
        options.expectedBitsPerPixelPerFrame ??
          DEFAULT_EXPECTED_BITS_PER_PIXEL_PER_FRAME,
        limits,
      );

    let result = await backend.encode({
      uri,
      outputWidth: width,
      outputHeight: height,
      bitrate,
      frames,
    });

    // If too large, try again with half bitrate, then fail if still too large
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
