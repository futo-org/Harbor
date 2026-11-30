import { requireNativeModule } from 'expo';

import { TranscodeError, type TranscodeErrorCode } from '../limits';
import type {
  EncodeRequest,
  EncodeResult,
  SourceHeader,
  SourceLimits,
  TranscodeBackend,
} from '../types';

const native = requireNativeModule<TranscodeBackend>('HarborVideoTranscoding');

const KNOWN_CODES: Record<TranscodeErrorCode, true> = {
  'source-too-large': true,
  'source-canvas-too-large': true,
  'source-too-many-frames': true,
  'too-many-frames': true,
  'output-too-large': true,
  unsupported: true,
  'decode-failed': true,
  'encode-failed': true,
};

function isKnownCode(code: unknown): code is TranscodeErrorCode {
  return typeof code === 'string' && Object.hasOwn(KNOWN_CODES, code);
}

function toTranscodeError(
  error: unknown,
  fallback: TranscodeErrorCode,
): TranscodeError {
  if (error instanceof TranscodeError) {
    return error;
  }
  const code = (error as { code?: unknown } | null)?.code;
  return new TranscodeError(
    isKnownCode(code) ? code : fallback,
    error instanceof Error ? error.message : 'Transcoding failed',
    { cause: error },
  );
}

/**
 * Native backend, implemented by the `HarborVideoTranscoding` Expo module on Android and iOS.
 * Returned URIs point at cache files owned by the caller, who must delete them after upload.
 */
export const nativeBackend: TranscodeBackend = {
  async readHeader(uri: string, limits: SourceLimits): Promise<SourceHeader> {
    try {
      return await native.readHeader(uri, limits);
    } catch (error) {
      throw toTranscodeError(error, 'decode-failed');
    }
  },

  async encode(request: EncodeRequest): Promise<EncodeResult> {
    try {
      return await native.encode(request);
    } catch (error) {
      throw toTranscodeError(error, 'encode-failed');
    }
  },
};
