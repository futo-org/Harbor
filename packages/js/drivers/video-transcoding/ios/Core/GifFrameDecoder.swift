import CoreGraphics
import Foundation
import ImageIO

/** One output frame, positioned in time by the TypeScript schedule. */
public struct ScheduledFrame: Sendable {
  public let sourceFrameIndex: Int
  public let timestampUs: Int64
  public let durationUs: Int64

  public init(sourceFrameIndex: Int, timestampUs: Int64, durationUs: Int64) {
    self.sourceFrameIndex = sourceFrameIndex
    self.timestampUs = timestampUs
    self.durationUs = durationUs
  }
}

/**
 * Decodes GIF frames with ImageIO and composites them sequentially onto an opaque black canvas.
 * ImageIO returns individual frame images without applying GIF disposal, so every intermediate
 * frame is drawn even when it is not emitted.
 */
public final class GifFrameDecoder {
  public let header: GifHeader
  public let frameCount: Int

  private let source: CGImageSource
  private let context: CGContext
  private let canvasWidth: Int
  private let canvasHeight: Int

  public init(url: URL) throws {
    let data = try InputFile.read(url, maxSourceBytes: Int64.max)
    let header = try GifHeaderReader.parse(data, maxSourceFrames: Int.max)
    guard header.canvasWidth > 0, header.canvasHeight > 0 else {
      throw decodeFailed("The GIF has no pixels.")
    }
    guard
      let source = CGImageSourceCreateWithURL(
        url as CFURL,
        [kCGImageSourceShouldCache: false] as CFDictionary
      )
    else {
      throw decodeFailed("The GIF couldn't be decoded.")
    }
    let imageCount = CGImageSourceGetCount(source)
    guard imageCount > 0 else {
      throw decodeFailed("The GIF has no frames.")
    }
    guard
      let context = GifFrameDecoder.makeCanvas(
        width: header.canvasWidth,
        height: header.canvasHeight
      )
    else {
      throw decodeFailed("Couldn't create the GIF canvas.")
    }

    self.header = header
    self.source = source
    self.frameCount = min(header.frames.count, imageCount)
    self.context = context
    self.canvasWidth = header.canvasWidth
    self.canvasHeight = header.canvasHeight
  }

  /** Validates the schedule against the decoded GIF's frame count. */
  public func validate(_ frames: [ScheduledFrame]) throws {
    if frames.isEmpty {
      throw encodeFailed("No frames to encode.")
    }

    var previousSourceIndex = -1
    var previousTimestampUs: Int64 = -1
    for frame in frames {
      if frame.sourceFrameIndex < 0 || frame.sourceFrameIndex >= frameCount {
        throw encodeFailed(
          "Frame index \(frame.sourceFrameIndex) is outside the GIF's \(frameCount) frames."
        )
      }
      if frame.sourceFrameIndex <= previousSourceIndex {
        throw encodeFailed("Frame source indices must be strictly increasing.")
      }
      if frame.timestampUs < 0 || frame.timestampUs <= previousTimestampUs {
        throw encodeFailed("Frame timestamps must be non-negative and strictly increasing.")
      }
      if frame.durationUs <= 0 {
        throw encodeFailed("Frame durations must be positive.")
      }
      previousSourceIndex = frame.sourceFrameIndex
      previousTimestampUs = frame.timestampUs
    }
  }

  /**
   * Decodes and composites every source frame up to the last scheduled index, invoking [onFrame]
   * with the full composite canvas for each scheduled frame.
   */
  public func forEachScheduledFrame(
    _ frames: [ScheduledFrame],
    onFrame: (CGImage) throws -> Void
  ) throws {
    try validate(frames)

    let lastSourceIndex = frames[frames.count - 1].sourceFrameIndex
    var nextScheduled = 0
    var previousFrame: GifFrame?
    var restoreImage: CGImage?

    for index in 0...lastSourceIndex {
      try autoreleasepool {
        if let previousFrame {
          switch previousFrame.disposal {
          case .restoreBackground:
            context.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
            context.fill(frameRect(previousFrame))
          case .restorePrevious:
            if let restoreImage {
              context.draw(restoreImage, in: fullCanvasRect)
            }
          case .none:
            break
          }
        }

        let frame = header.frames[index]
        restoreImage = frame.disposal == .restorePrevious ? context.makeImage() : nil

        guard let image = CGImageSourceCreateImageAtIndex(source, index, nil) else {
          throw decodeFailed("Couldn't decode GIF frame \(index).")
        }
        if frame.width > 0 && frame.height > 0 {
          let destination: CGRect
          if image.width == frame.width && image.height == frame.height {
            destination = frameRect(frame)
          } else {
            destination = fullCanvasRect
          }
          context.draw(image, in: destination)
        }
        previousFrame = frame

        if index == frames[nextScheduled].sourceFrameIndex {
          guard let composited = context.makeImage() else {
            throw decodeFailed("Couldn't snapshot GIF frame \(index).")
          }
          try onFrame(composited)
          nextScheduled += 1
        }
      }
    }

    if nextScheduled != frames.count {
      throw decodeFailed("Couldn't decode every scheduled GIF frame.")
    }
  }

  private var fullCanvasRect: CGRect {
    CGRect(x: 0, y: 0, width: CGFloat(canvasWidth), height: CGFloat(canvasHeight))
  }

  private func frameRect(_ frame: GifFrame) -> CGRect {
    CGRect(
      x: CGFloat(frame.left),
      y: CGFloat(frame.top),
      width: CGFloat(frame.width),
      height: CGFloat(frame.height)
    )
  }

  private static func makeCanvas(width: Int, height: Int) -> CGContext? {
    let colorSpace = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
    let bitmapInfo =
      CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    guard
      let context = CGContext(
        data: nil,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: colorSpace,
        bitmapInfo: bitmapInfo
      )
    else {
      return nil
    }
    context.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: CGFloat(width), height: CGFloat(height)))
    context.interpolationQuality = .high
    return context
  }
}
