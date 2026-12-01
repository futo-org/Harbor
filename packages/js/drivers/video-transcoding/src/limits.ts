/**
 * Size and processing constraints for a transcode operation.
 */
export type TranscodeLimits = {
  /** Limits the input source file size, checked before reading the file. */
  maxSourceBytes: number;
  /**
   * Limits the number of pixels in any given frame of the input video, which is a function of the
   * video's resolution. Bounds memory overhead of transcoding.
   */
  maxSourcePixels: number;
  /**
   * Limits the number of frames in the input, checked while reading file headers. Bounds the memory
   * overhead of reading a file.
   */
  maxSourceFrames: number;
  /** Limits the number of frames in the output video, after adusting for `maxFps`. */
  maxOutputFrames: number;
  /** Limits the nuumber of pixels in any given frame of the output video. */
  maxOutputPixels: number;
  /** Limits output file size. Tries with a lower bit-rate if the limit is exceeded. */
  maxOutputBytes: number;
  /** Output frame rate cap. Will merge frames until the target frame rate has been reached. */
  maxFps: number;
};

export const DEFAULT_TRANSCODE_LIMITS: Readonly<TranscodeLimits> = {
  maxSourceBytes: 50_000_000, // 50MB input file size
  maxSourcePixels: 4_000_000, // fits 2560 x 1440 resolution or equivalent
  maxSourceFrames: 500, // Extra headroom for GIFs whose frames get merged
  maxOutputFrames: 200, // Fits most social media GIFs
  maxOutputPixels: 1_000_000, // outputs 1280 x 720 resolution or equivalent
  maxOutputBytes: 5_000_000, // 5MB output file size
  maxFps: 30,
};

export type TranscodeErrorCode =
  /** Source file exceeds `limits.maxSourceBytes` */
  | 'source-too-large'
  /** Frame resolution exceeds `limits.maxSourcePixels` */
  | 'source-canvas-too-large'
  /** Frame count in the source exceeds `limits.maxSourceFrames` */
  | 'source-too-many-frames'
  /** Frame count in video output exceeds `limits.maxOutputFrames` */
  | 'too-many-frames'
  /** The video output is over `limits.maxOutputBytes`, even after trying a lower bitrate */
  | 'output-too-large'
  /** No usable H.264 encoder (such as a browser without WebCodecs H.264) */
  | 'unsupported'
  | 'decode-failed'
  | 'encode-failed';

export class TranscodeError extends Error {
  readonly code: TranscodeErrorCode;

  constructor(
    code: TranscodeErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'TranscodeError';
    this.code = code;
  }
}

/**
 * Estimated bits required for every pixel of every frame for the output H.264 when transcoding
 * common GIFs. This value should be tuned to match real data when available.
 */
const BITS_PER_PIXEL_PER_FRAME = 0.1;

/**
 * Selects an equal-aspect-ratio resolution that fits within `maxOutputSize` limits.
 *
 * Rounds down to even dimensions because H.264 4:2:0 requires an even width and height.
 */
export function calcOutputResolution(
  canvasWidth: number,
  canvasHeight: number,
  maxOutputPixels: number,
): { width: number; height: number } {
  if (canvasWidth <= 0 || canvasHeight <= 0) {
    throw new TranscodeError('decode-failed', 'The source has no pixels.');
  }

  const sourcePixels = canvasWidth * canvasHeight;
  const scale =
    sourcePixels <= maxOutputPixels
      ? 1
      : Math.sqrt(maxOutputPixels / sourcePixels);

  return {
    width: Math.max(2, Math.floor((canvasWidth * scale) / 2) * 2),
    height: Math.max(2, Math.floor((canvasHeight * scale) / 2) * 2),
  };
}

/**
 * Selects a bitrate from the `BITS_PER_PIXEL_PER_FRAME` estimate, capped at the average bitrate
 * that fills `limits.maxOutputBytes` over `durationUs`.
 */
export function calcBitrate(
  width: number,
  height: number,
  fps: number,
  durationUs: number,
  limits: Pick<TranscodeLimits, 'maxOutputBytes'>,
): number {
  const estimated = width * height * fps * BITS_PER_PIXEL_PER_FRAME;
  const maxBitrate =
    durationUs > 0
      ? (limits.maxOutputBytes * 8 * 1_000_000) / durationUs
      : Number.POSITIVE_INFINITY;
  return Math.round(Math.min(estimated, maxBitrate));
}
