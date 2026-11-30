import { nativeBackend } from './src/native/nativeBackend';
import { createTranscoder } from './src/transcode';

export {
  DEFAULT_TRANSCODE_LIMITS,
  TranscodeError,
  type TranscodeErrorCode,
  type TranscodeLimits,
} from './src/limits';
export type { TranscodeOptions, TranscodeResult } from './src/types';

/** Transcode an animated GIF to H.264 MP4, and also return a thumbnail. */
export const transcode = createTranscoder(nativeBackend);
