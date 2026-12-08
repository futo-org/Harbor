package org.futo.harbor.videotranscoding

import expo.modules.kotlin.exception.CodedException

/**
 * Error codes shared with the TypeScript `TranscodeErrorCode` union. The JS wrapper maps these
 * verbatim onto `TranscodeError`.
 */
object TranscodeErrorCode {
  const val SOURCE_TOO_LARGE = "source-too-large"
  const val SOURCE_CANVAS_TOO_LARGE = "source-canvas-too-large"
  const val SOURCE_TOO_MANY_FRAMES = "source-too-many-frames"
  const val TOO_MANY_FRAMES = "too-many-frames"
  const val OUTPUT_TOO_LARGE = "output-too-large"
  const val UNSUPPORTED = "unsupported"
  const val DECODE_FAILED = "decode-failed"
  const val ENCODE_FAILED = "encode-failed"
}

/**
 * A native failure carrying one of the [TranscodeErrorCode] values. Expo serializes the explicit
 * code into the JS error's `code` field.
 */
open class TranscodeException(
  code: String,
  message: String,
  cause: Throwable? = null,
) : CodedException(code, message, cause)

fun decodeFailed(message: String, cause: Throwable? = null) =
  TranscodeException(TranscodeErrorCode.DECODE_FAILED, message, cause)

fun encodeFailed(message: String, cause: Throwable? = null) =
  TranscodeException(TranscodeErrorCode.ENCODE_FAILED, message, cause)

fun unsupported(message: String, cause: Throwable? = null) =
  TranscodeException(TranscodeErrorCode.UNSUPPORTED, message, cause)

fun sourceTooLarge(bytes: Long, maxSourceBytes: Long) =
  TranscodeException(
    TranscodeErrorCode.SOURCE_TOO_LARGE,
    "The file is $bytes bytes, over the $maxSourceBytes-byte limit.",
  )

fun sourceTooManyFrames(maxSourceFrames: Int) =
  TranscodeException(
    TranscodeErrorCode.SOURCE_TOO_MANY_FRAMES,
    "The GIF has more than $maxSourceFrames frames.",
  )
