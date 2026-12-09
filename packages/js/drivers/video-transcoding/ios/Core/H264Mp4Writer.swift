import AVFoundation
import CoreMedia
import CoreVideo
import Foundation
import VideoToolbox

/** Files produced by [H264Mp4Writer.encode]. */
public struct EncodeResult: Sendable {
  public let outputURL: URL
  public let thumbnailURL: URL
  public let byteSize: Int

  public init(outputURL: URL, thumbnailURL: URL, byteSize: Int) {
    self.outputURL = outputURL
    self.thumbnailURL = thumbnailURL
    self.byteSize = byteSize
  }
}

/**
 * Encodes composited GIF frames into an H.264 Constrained Baseline MP4 with no audio. Explicit
 * sample durations are attached to every frame so the final frame contributes its full duration.
 */
public enum H264Mp4Writer {
  private static let finishTimeout: TimeInterval = 30
  private static let pollInterval: TimeInterval = 0.01
  private static let encoderNotFoundCode = -11834

  /** The app cache directory where transcodes are written. The caller owns the files. */
  public static func outputDirectory() throws -> URL {
    guard
      let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
    else {
      throw encodeFailed("Couldn't find the app cache directory.")
    }
    let directory = caches.appendingPathComponent("video-transcoding", isDirectory: true)
    do {
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    } catch {
      throw encodeFailed("Couldn't create the output directory.", cause: error)
    }
    return directory
  }

  public static func encode(
    sourceURL: URL,
    outputDirectory: URL,
    outputWidth: Int,
    outputHeight: Int,
    bitrate: Int,
    frames: [ScheduledFrame]
  ) throws -> EncodeResult {
    try validateRequest(
      outputWidth: outputWidth,
      outputHeight: outputHeight,
      bitrate: bitrate,
      frames: frames
    )

    let fileManager = FileManager.default
    if !fileManager.fileExists(atPath: outputDirectory.path) {
      do {
        try fileManager.createDirectory(at: outputDirectory, withIntermediateDirectories: true)
      } catch {
        throw encodeFailed("Couldn't create the output directory.", cause: error)
      }
    }

    let id = UUID().uuidString
    let outputURL = outputDirectory.appendingPathComponent("\(id).mp4")
    let thumbnailURL = outputDirectory.appendingPathComponent("\(id)-thumb.png")
    var succeeded = false
    defer {
      if !succeeded {
        try? fileManager.removeItem(at: outputURL)
        try? fileManager.removeItem(at: thumbnailURL)
      }
    }

    do {
      let decoder = try GifFrameDecoder(url: sourceURL)
      try decoder.validate(frames)

      let renderer = try FrameRenderer(width: outputWidth, height: outputHeight)
      let started = try startWriter(
        outputURL: outputURL,
        width: outputWidth,
        height: outputHeight,
        bitrate: bitrate,
        frameRate: maxFrameRate(frames)
      )
      guard started.writer.startWriting() else {
        throw writerFailure("Couldn't start the video writer.", writer: started.writer)
      }
      started.writer.startSession(atSourceTime: .zero)

      var frameIndex = 0
      var formatDescription: CMVideoFormatDescription?
      var thumbnailWritten = false

      try decoder.forEachScheduledFrame(frames) { composited in
        let frame = frames[frameIndex]
        frameIndex += 1

        let pixelBuffer = try renderer.makePixelBuffer()
        try renderer.render(composited, into: pixelBuffer)

        if !thumbnailWritten {
          let thumbnail = try renderer.makeThumbnailImage(from: composited)
          try renderer.writePNG(thumbnail, to: thumbnailURL)
          thumbnailWritten = true
        }

        let description: CMVideoFormatDescription
        if let formatDescription {
          description = formatDescription
        } else {
          var created: CMVideoFormatDescription?
          let status = CMVideoFormatDescriptionCreateForImageBuffer(
            allocator: kCFAllocatorDefault,
            imageBuffer: pixelBuffer,
            formatDescriptionOut: &created
          )
          guard status == noErr, let created else {
            throw encodeFailed("Couldn't describe the video frame (\(status)).")
          }
          formatDescription = created
          description = created
        }

        let sampleBuffer = try makeSampleBuffer(
          pixelBuffer: pixelBuffer,
          formatDescription: description,
          timestampUs: frame.timestampUs,
          durationUs: frame.durationUs
        )
        try append(
          sampleBuffer,
          to: started.input,
          writer: started.writer,
          deadline: Date().addingTimeInterval(finishTimeout)
        )
      }

      guard thumbnailWritten else {
        throw encodeFailed("No thumbnail was written.")
      }

      started.input.markAsFinished()
      let semaphore = DispatchSemaphore(value: 0)
      started.writer.finishWriting { semaphore.signal() }
      if semaphore.wait(timeout: .now() + finishTimeout) == .timedOut {
        started.writer.cancelWriting()
        throw encodeFailed("Timed out finishing the video.")
      }
      guard started.writer.status == .completed else {
        throw writerFailure("The video writer didn't finish.", writer: started.writer)
      }

      let attributes: [FileAttributeKey: Any]
      do {
        attributes = try fileManager.attributesOfItem(atPath: outputURL.path)
      } catch {
        throw encodeFailed("The encoder produced no video.", cause: error)
      }
      guard let byteSize = (attributes[.size] as? NSNumber)?.int64Value, byteSize > 0 else {
        throw encodeFailed("The encoder produced an empty video.")
      }
      guard fileManager.fileExists(atPath: thumbnailURL.path) else {
        throw encodeFailed("No thumbnail was written.")
      }

      succeeded = true
      return EncodeResult(
        outputURL: outputURL,
        thumbnailURL: thumbnailURL,
        byteSize: Int(byteSize)
      )
    } catch let error as TranscodeException {
      throw error
    } catch {
      throw encodeFailed("Encoding failed.", cause: error)
    }
  }

  private static func validateRequest(
    outputWidth: Int,
    outputHeight: Int,
    bitrate: Int,
    frames: [ScheduledFrame]
  ) throws {
    if outputWidth <= 0 || outputHeight <= 0 {
      throw encodeFailed("The output dimensions must be positive.")
    }
    if outputWidth % 2 != 0 || outputHeight % 2 != 0 {
      throw encodeFailed("H.264 requires even output dimensions, got \(outputWidth)x\(outputHeight).")
    }
    if bitrate <= 0 {
      throw encodeFailed("The bitrate must be positive.")
    }
    if frames.isEmpty {
      throw encodeFailed("No frames to encode.")
    }
  }

  private static func maxFrameRate(_ frames: [ScheduledFrame]) -> Int {
    let shortest = frames.map(\.durationUs).min() ?? 0
    guard shortest > 0 else {
      return 30
    }
    return Int((1_000_000.0 / Double(shortest)).rounded(.up))
  }

  private struct StartedWriter {
    let writer: AVAssetWriter
    let input: AVAssetWriterInput
  }

  private static func startWriter(
    outputURL: URL,
    width: Int,
    height: Int,
    bitrate: Int,
    frameRate: Int
  ) throws -> StartedWriter {
    let writer: AVAssetWriter
    do {
      writer = try AVAssetWriter(outputURL: outputURL, fileType: .mp4)
    } catch {
      if isEncoderNotFound(error) {
        throw unsupported("No H.264 encoder is available.", cause: error)
      }
      throw encodeFailed("Couldn't create the video writer.", cause: error)
    }

    // Ask for Constrained Baseline explicitly: the plain Baseline preset makes the iOS hardware
    // encoder leave constraint_set1 unset (avc1.42000d instead of avc1.42c00d). The simulator's
    // writer rejects that profile, so it gets the Baseline preset.
    #if targetEnvironment(simulator)
      let profileLevel = AVVideoProfileLevelH264BaselineAutoLevel
    #else
      let profileLevel = kVTProfileLevel_H264_ConstrainedBaseline_AutoLevel as String
    #endif
    let compression: [String: Any] = [
      AVVideoAverageBitRateKey: bitrate,
      AVVideoProfileLevelKey: profileLevel,
      AVVideoExpectedSourceFrameRateKey: frameRate,
      AVVideoMaxKeyFrameIntervalKey: max(1, Int((Double(frameRate) * 2).rounded())),
      AVVideoAllowFrameReorderingKey: false,
      AVVideoH264EntropyModeKey: AVVideoH264EntropyModeCAVLC,
    ]
    let settings: [String: Any] = [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: width,
      AVVideoHeightKey: height,
      AVVideoCompressionPropertiesKey: compression,
      // Tag the stream explicitly. Untagged SD video gets decoded as BT.601 while VideoToolbox
      // encodes BT.709, which shifts saturated colors (pure red decodes as ~231,0,1).
      AVVideoColorPropertiesKey: [
        AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
        AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
        AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
      ],
    ]
    guard writer.canApply(outputSettings: settings, forMediaType: .video) else {
      throw unsupported("No H.264 encoder supports \(width)x\(height).")
    }

    let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
    input.expectsMediaDataInRealTime = false
    guard writer.canAdd(input) else {
      throw encodeFailed("The video writer can't add a video track.")
    }
    writer.add(input)
    return StartedWriter(writer: writer, input: input)
  }

  private static func makeSampleBuffer(
    pixelBuffer: CVPixelBuffer,
    formatDescription: CMVideoFormatDescription,
    timestampUs: Int64,
    durationUs: Int64
  ) throws -> CMSampleBuffer {
    var timing = CMSampleTimingInfo(
      duration: CMTime(value: durationUs, timescale: 1_000_000),
      presentationTimeStamp: CMTime(value: timestampUs, timescale: 1_000_000),
      decodeTimeStamp: .invalid
    )
    var sampleBuffer: CMSampleBuffer?
    let status = CMSampleBufferCreateReadyWithImageBuffer(
      allocator: kCFAllocatorDefault,
      imageBuffer: pixelBuffer,
      formatDescription: formatDescription,
      sampleTiming: &timing,
      sampleBufferOut: &sampleBuffer
    )
    guard status == noErr, let sampleBuffer else {
      throw encodeFailed("Couldn't create a video sample (\(status)).")
    }
    return sampleBuffer
  }

  private static func append(
    _ sampleBuffer: CMSampleBuffer,
    to input: AVAssetWriterInput,
    writer: AVAssetWriter,
    deadline: Date
  ) throws {
    while !input.isReadyForMoreMediaData {
      switch writer.status {
      case .failed, .cancelled:
        throw writerFailure("The video encoder stopped.", writer: writer)
      case .unknown, .writing, .completed:
        break
      @unknown default:
        break
      }
      if Date() >= deadline {
        throw encodeFailed("Timed out waiting for the video encoder.")
      }
      Thread.sleep(forTimeInterval: pollInterval)
    }
    if writer.status == .failed {
      throw writerFailure("The video encoder failed.", writer: writer)
    }
    guard input.append(sampleBuffer) else {
      throw writerFailure("The video encoder rejected a frame.", writer: writer)
    }
  }

  private static func writerFailure(_ message: String, writer: AVAssetWriter) -> TranscodeException {
    if let error = writer.error, isEncoderNotFound(error) {
      return unsupported(message, cause: error)
    }
    return encodeFailed(message, cause: writer.error)
  }

  private static func isEncoderNotFound(_ error: Error) -> Bool {
    let nsError = error as NSError
    return nsError.domain == AVFoundationErrorDomain && nsError.code == encoderNotFoundCode
  }
}
