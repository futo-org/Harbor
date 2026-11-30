import CoreGraphics
import CoreVideo
import Foundation
import ImageIO
import UniformTypeIdentifiers

/**
 * Draws composited GIF frames into BGRA pixel buffers at the output resolution. Transparent pixels
 * are flattened onto opaque black, matching the Android encoder surface canvas.
 */
public final class FrameRenderer {
  public let width: Int
  public let height: Int

  private let pool: CVPixelBufferPool
  private let colorSpace: CGColorSpace

  public init(width: Int, height: Int) throws {
    guard width > 0, height > 0 else {
      throw encodeFailed("The output dimensions must be positive.")
    }
    self.width = width
    self.height = height
    self.colorSpace = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()

    let attributes: [CFString: Any] = [
      kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey: width,
      kCVPixelBufferHeightKey: height,
      kCVPixelBufferCGImageCompatibilityKey: true,
      kCVPixelBufferCGBitmapContextCompatibilityKey: true,
      kCVPixelBufferIOSurfacePropertiesKey: [:] as [String: Any],
    ]
    var pool: CVPixelBufferPool?
    let status = CVPixelBufferPoolCreate(
      kCFAllocatorDefault,
      nil,
      attributes as CFDictionary,
      &pool
    )
    guard status == kCVReturnSuccess, let pool else {
      throw encodeFailed("Couldn't create the frame buffer pool (\(status)).")
    }
    self.pool = pool
  }

  /** Allocates one BGRA pixel buffer at the output resolution. */
  public func makePixelBuffer() throws -> CVPixelBuffer {
    var pixelBuffer: CVPixelBuffer?
    let status = CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &pixelBuffer)
    guard status == kCVReturnSuccess, let pixelBuffer else {
      throw encodeFailed("Couldn't allocate a frame buffer (\(status)).")
    }
    return pixelBuffer
  }

  /** Renders [image] scaled to the output resolution into [pixelBuffer]. */
  public func render(_ image: CGImage, into pixelBuffer: CVPixelBuffer) throws {
    CVPixelBufferLockBaseAddress(pixelBuffer, [])
    defer { CVPixelBufferUnlockBaseAddress(pixelBuffer, []) }

    guard let baseAddress = CVPixelBufferGetBaseAddress(pixelBuffer) else {
      throw encodeFailed("The frame buffer has no base address.")
    }
    guard let context = makeContext(data: baseAddress, bytesPerRow: CVPixelBufferGetBytesPerRow(pixelBuffer))
    else {
      throw encodeFailed("Couldn't create the output canvas.")
    }
    draw(image, in: context)
  }

  /** Renders [image] at the output resolution as a standalone image, for the PNG thumbnail. */
  public func makeThumbnailImage(from image: CGImage) throws -> CGImage {
    guard let context = makeContext(data: nil, bytesPerRow: width * 4) else {
      throw encodeFailed("Couldn't create the thumbnail canvas.")
    }
    draw(image, in: context)
    guard let thumbnail = context.makeImage() else {
      throw encodeFailed("Couldn't snapshot the thumbnail.")
    }
    return thumbnail
  }

  /** Writes [image] as a PNG file. */
  public func writePNG(_ image: CGImage, to url: URL) throws {
    guard
      let destination = CGImageDestinationCreateWithURL(
        url as CFURL,
        UTType.png.identifier as CFString,
        1,
        nil
      )
    else {
      throw encodeFailed("Couldn't create the thumbnail file.")
    }
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else {
      throw encodeFailed("Couldn't write the thumbnail.")
    }
  }

  private func makeContext(data: UnsafeMutableRawPointer?, bytesPerRow: Int) -> CGContext? {
    let bitmapInfo =
      CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    return CGContext(
      data: data,
      width: width,
      height: height,
      bitsPerComponent: 8,
      bytesPerRow: bytesPerRow,
      space: colorSpace,
      bitmapInfo: bitmapInfo
    )
  }

  /**
   * Fills the canvas with opaque black, then draws the composited frame scaled to the output size.
   * A CGBitmapContext over a pixel buffer already stores row zero at the top, so no CTM flip is
   * needed; the asymmetric orientation fixture proves this.
   */
  private func draw(_ image: CGImage, in context: CGContext) {
    context.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
  }
}
