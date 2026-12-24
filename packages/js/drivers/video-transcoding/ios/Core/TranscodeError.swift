import Foundation

/** Error codes shared with the TypeScript `TranscodeErrorCode` union. */
public enum TranscodeErrorCode: String, Sendable {
  case sourceTooLarge = "source-too-large"
  case sourceCanvasTooLarge = "source-canvas-too-large"
  case sourceTooManyFrames = "source-too-many-frames"
  case tooManyFrames = "too-many-frames"
  case outputTooLarge = "output-too-large"
  case unsupported
  case decodeFailed = "decode-failed"
  case encodeFailed = "encode-failed"
}

/**
 * A transcoding failure carrying one of the [TranscodeErrorCode] values. The Expo module wrapper
 * translates this into an Expo `Exception` so JS receives the code verbatim.
 */
public final class TranscodeException: Error, @unchecked Sendable {
  public let code: TranscodeErrorCode
  public let message: String
  public let cause: Error?

  public init(_ code: TranscodeErrorCode, _ message: String, cause: Error? = nil) {
    self.code = code
    self.message = message
    self.cause = cause
  }
}

public func decodeFailed(_ message: String, cause: Error? = nil) -> TranscodeException {
  TranscodeException(.decodeFailed, message, cause: cause)
}

public func encodeFailed(_ message: String, cause: Error? = nil) -> TranscodeException {
  TranscodeException(.encodeFailed, message, cause: cause)
}

public func unsupported(_ message: String, cause: Error? = nil) -> TranscodeException {
  TranscodeException(.unsupported, message, cause: cause)
}

public func sourceTooLarge(bytes: Int64, maxSourceBytes: Int64) -> TranscodeException {
  TranscodeException(
    .sourceTooLarge,
    "The file is \(bytes) bytes, over the \(maxSourceBytes)-byte limit."
  )
}

public func sourceTooManyFrames(maxSourceFrames: Int) -> TranscodeException {
  TranscodeException(
    .sourceTooManyFrames,
    "The GIF has more than \(maxSourceFrames) frames."
  )
}
