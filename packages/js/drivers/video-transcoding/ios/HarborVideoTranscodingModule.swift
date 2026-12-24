import ExpoModulesCore
import Foundation

/** JS-facing limits used by the header pass. */
struct SourceLimitsRecord: Record {
  @Field var maxSourceBytes: Double = 0
  @Field var maxSourceFrames: Double = 0
}

/** JS-facing frame metadata returned by `readHeader`. */
struct SourceFrameInfoRecord: Record {
  @Field var left: Int = 0
  @Field var top: Int = 0
  @Field var width: Int = 0
  @Field var height: Int = 0
  @Field var delayMs: Int = 0
}

/** JS-facing header returned by `readHeader`. */
struct SourceHeaderRecord: Record {
  @Field var byteSize: Double = 0
  @Field var canvasWidth: Int = 0
  @Field var canvasHeight: Int = 0
  @Field var frames: [SourceFrameInfoRecord] = []
}

/** JS-facing scheduled frame passed to `encode`. */
struct ScheduledFrameRecord: Record {
  @Field var sourceFrameIndex: Int = 0
  @Field var timestampMicroseconds: Double = 0
  @Field var durationMicroseconds: Double = 0
}

/** JS-facing encode request. */
struct EncodeRequestRecord: Record {
  @Field var uri: String = ""
  @Field var outputWidth: Int = 0
  @Field var outputHeight: Int = 0
  @Field var bitrate: Double = 0
  @Field var frames: [ScheduledFrameRecord] = []
}

/** JS-facing encode result. */
struct EncodeResultRecord: Record {
  @Field var uri: String = ""
  @Field var thumbnailUri: String = ""
  @Field var byteSize: Double = 0
}

public final class HarborVideoTranscodingModule: Module {
  private let queue = DispatchQueue(
    label: "org.futo.harbor.videotranscoding",
    qos: .userInitiated
  )

  public func definition() -> ModuleDefinition {
    Name("HarborVideoTranscoding")

    AsyncFunction("readHeader") { (uri: String, limits: SourceLimitsRecord) -> SourceHeaderRecord in
      try translate(fallback: .decodeFailed) {
        let maxSourceBytes = try int64(
          limits.maxSourceBytes,
          name: "maxSourceBytes",
          fallback: .decodeFailed
        )
        let maxSourceFrames = try int(
          limits.maxSourceFrames,
          name: "maxSourceFrames",
          fallback: .decodeFailed
        )
        let input = try InputFile.open(uri, maxSourceBytes: maxSourceBytes)
        defer { input.close() }
        let header = try GifHeaderReader.parse(
          input.data,
          maxSourceFrames: maxSourceFrames
        )
        return toRecord(header)
      }
    }.runOnQueue(queue)

    AsyncFunction("encode") { (request: EncodeRequestRecord) -> EncodeResultRecord in
      try translate(fallback: .encodeFailed) {
        if request.uri.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
          throw encodeFailed("The request has no source URI.")
        }
        let bitrate = try int(request.bitrate, name: "bitrate", fallback: .encodeFailed)
        let frames = try request.frames.map { frame -> ScheduledFrame in
          ScheduledFrame(
            sourceFrameIndex: frame.sourceFrameIndex,
            timestampUs: try int64(
              frame.timestampMicroseconds,
              name: "timestampMicroseconds",
              fallback: .encodeFailed
            ),
            durationUs: try int64(
              frame.durationMicroseconds,
              name: "durationMicroseconds",
              fallback: .encodeFailed
            )
          )
        }
        let result = try H264Mp4Writer.encode(
          sourceURL: try InputFile.url(for: request.uri),
          outputDirectory: try H264Mp4Writer.outputDirectory(),
          outputWidth: request.outputWidth,
          outputHeight: request.outputHeight,
          bitrate: bitrate,
          frames: frames
        )
        return toRecord(result)
      }
    }.runOnQueue(queue)
  }
}

private func toRecord(_ header: GifHeader) -> SourceHeaderRecord {
  var record = SourceHeaderRecord()
  record.byteSize = Double(header.byteSize)
  record.canvasWidth = header.canvasWidth
  record.canvasHeight = header.canvasHeight
  record.frames = header.frames.map { frame in
    var info = SourceFrameInfoRecord()
    info.left = frame.left
    info.top = frame.top
    info.width = frame.width
    info.height = frame.height
    info.delayMs = frame.delayMs
    return info
  }
  return record
}

private func toRecord(_ result: EncodeResult) -> EncodeResultRecord {
  var record = EncodeResultRecord()
  record.uri = result.outputURL.absoluteString
  record.thumbnailUri = result.thumbnailURL.absoluteString
  record.byteSize = Double(result.byteSize)
  return record
}

private func translate<T>(
  fallback: TranscodeErrorCode,
  _ body: () throws -> T
) throws -> T {
  do {
    return try body()
  } catch let error as TranscodeException {
    let exception = Exception(
      name: "TranscodeException",
      description: error.message,
      code: error.code.rawValue
    )
    exception.cause = error.cause
    throw exception
  } catch {
    let exception = Exception(
      name: "TranscodeException",
      description: "Transcoding failed.",
      code: fallback.rawValue
    )
    exception.cause = error
    throw exception
  }
}

private func int64(
  _ value: Double,
  name: String,
  fallback: TranscodeErrorCode
) throws -> Int64 {
  let minimum = -9_223_372_036_854_775_808.0
  let maximum = 9_223_372_036_854_775_808.0
  guard value.isFinite, value >= minimum, value < maximum else {
    throw TranscodeException(fallback, "\(name) must be a number in the Int64 range.")
  }
  return Int64(value)
}

private func int(
  _ value: Double,
  name: String,
  fallback: TranscodeErrorCode
) throws -> Int {
  let converted = try int64(value, name: name, fallback: fallback)
  guard converted >= Int64(Int.min), converted <= Int64(Int.max) else {
    throw TranscodeException(fallback, "\(name) must be a number in the Int range.")
  }
  return Int(converted)
}
