import Foundation

/** How a GIF frame's pixels are cleared before the next frame is drawn. */
public enum GifDisposalMethod: Sendable, Equatable {
  case none
  case restoreBackground
  case restorePrevious
}

/** Frame geometry, timing, and compositing metadata read from a GIF's headers. */
public struct GifFrame: Sendable {
  public let left: Int
  public let top: Int
  public let width: Int
  public let height: Int
  public let delayMs: Int
  public let disposal: GifDisposalMethod
  public let hasTransparency: Bool
  public let transparentIndex: Int

  public init(
    left: Int,
    top: Int,
    width: Int,
    height: Int,
    delayMs: Int,
    disposal: GifDisposalMethod,
    hasTransparency: Bool,
    transparentIndex: Int
  ) {
    self.left = left
    self.top = top
    self.width = width
    self.height = height
    self.delayMs = delayMs
    self.disposal = disposal
    self.hasTransparency = hasTransparency
    self.transparentIndex = transparentIndex
  }
}

/** Canvas dimensions, file size, and per-frame metadata for a GIF. */
public struct GifHeader: Sendable {
  public let byteSize: Int
  public let canvasWidth: Int
  public let canvasHeight: Int
  public let frames: [GifFrame]

  public init(byteSize: Int, canvasWidth: Int, canvasHeight: Int, frames: [GifFrame]) {
    self.byteSize = byteSize
    self.canvasWidth = canvasWidth
    self.canvasHeight = canvasHeight
    self.frames = frames
  }
}

/** A direct port of the web engine's `parseGifHeader` (src/web/gif-header.ts). */
public enum GifHeaderReader {
  /** Begins a new frame of the GIF. */
  private static let imageDescriptor: UInt8 = 0x2c

  /** Begins an extension block. */
  private static let extensionIntroducer: UInt8 = 0x21

  /** Begins a Graphic Control block, which may be inserted before a frame to affect its delay. */
  private static let graphicControlLabel: UInt8 = 0xf9

  /** Ends the GIF file. */
  private static let trailer: UInt8 = 0x3b

  public static func parse(_ data: Data, maxSourceFrames: Int) throws -> GifHeader {
    var cursor = Cursor(data: data)
    var canvasWidth = 0
    var canvasHeight = 0
    var frames: [GifFrame] = []
    var pending = PendingControl()

    do {
      let signature = try cursor.bytes(6)
      let signatureString = String(decoding: signature, as: UTF8.self)
      if signatureString != "GIF87a" && signatureString != "GIF89a" {
        throw decodeFailed("The file is not a GIF.")
      }

      canvasWidth = Int(try cursor.u16())
      canvasHeight = Int(try cursor.u16())
      let screenFlags = try cursor.u8()

      cursor.skip(2)
      skipColorTable(&cursor, flags: screenFlags)

      parseLoop: while !cursor.atEnd {
        let introducer = try cursor.u8()
        switch introducer {
        case trailer:
          break parseLoop
        case extensionIntroducer:
          let label = try cursor.u8()
          if label == graphicControlLabel {
            pending = try readGraphicControl(&cursor)
          }
          try skipSubBlocks(&cursor)
        case imageDescriptor:
          let left = Int(try cursor.u16())
          let top = Int(try cursor.u16())
          let width = Int(try cursor.u16())
          let height = Int(try cursor.u16())
          let imageFlags = try cursor.u8()

          skipColorTable(&cursor, flags: imageFlags)
          cursor.skip(1) // LZW minimum code size
          try skipSubBlocks(&cursor)

          if frames.count >= maxSourceFrames {
            throw sourceTooManyFrames(maxSourceFrames: maxSourceFrames)
          }

          frames.append(
            GifFrame(
              left: left,
              top: top,
              width: width,
              height: height,
              delayMs: pending.delayMs,
              disposal: pending.disposal,
              hasTransparency: pending.hasTransparency,
              transparentIndex: pending.transparentIndex
            )
          )
          pending = PendingControl()
        default:
          throw decodeFailed(
            "Unknown GIF block 0x\(String(introducer, radix: 16)) at byte \(cursor.position - 1)."
          )
        }
      }
    } catch is TruncatedGifException {
      // Accept truncation after at least one frame, matching the web parser.
      if frames.isEmpty {
        throw decodeFailed("The file ended unexpectedly.")
      }
    }

    if frames.isEmpty {
      throw decodeFailed("The GIF has no frames.")
    }
    return GifHeader(
      byteSize: data.count,
      canvasWidth: canvasWidth,
      canvasHeight: canvasHeight,
      frames: frames
    )
  }

  /** Checks whether the GIF colour table exists and skips it. */
  private static func skipColorTable(_ cursor: inout Cursor, flags: UInt8) {
    if flags & 0x80 != 0 {
      cursor.skip(3 << (Int(flags & 0x07) + 1))
    }
  }

  /** Reads a Graphic Control extension's first sub-block. */
  private static func readGraphicControl(_ cursor: inout Cursor) throws -> PendingControl {
    let size = Int(try cursor.u8())
    if size < 4 {
      cursor.skip(size)
      return PendingControl()
    }

    let packed = try cursor.u8()
    let delayMs = Int(try cursor.u16()) * 10
    let transparentIndex = Int(try cursor.u8())
    cursor.skip(size - 4)

    let disposal: GifDisposalMethod
    switch (packed >> 2) & 0x07 {
    case 2:
      disposal = .restoreBackground
    case 3:
      disposal = .restorePrevious
    default:
      disposal = .none
    }

    return PendingControl(
      delayMs: delayMs,
      disposal: disposal,
      hasTransparency: packed & 0x01 != 0,
      transparentIndex: transparentIndex
    )
  }

  /**
   * Keeps reading the first byte of each sub-block (which should be its size), and skipping, until
   * a size of zero marks the end of the sub-blocks.
   */
  private static func skipSubBlocks(_ cursor: inout Cursor) throws {
    var size = Int(try cursor.u8())
    while size != 0 {
      cursor.skip(size)
      size = Int(try cursor.u8())
    }
  }

  private struct PendingControl {
    var delayMs = 0
    var disposal: GifDisposalMethod = .none
    var hasTransparency = false
    var transparentIndex = 0
  }

  private struct TruncatedGifException: Error {}

  private struct Cursor {
    let data: Data
    var position = 0

    var atEnd: Bool {
      position >= data.count
    }

    mutating func u8() throws -> UInt8 {
      try check(1)
      defer { position += 1 }
      return data[data.startIndex + position]
    }

    mutating func u16() throws -> UInt16 {
      try check(2)
      let low = data[data.startIndex + position]
      let high = data[data.startIndex + position + 1]
      position += 2
      return UInt16(low) | (UInt16(high) << 8)
    }

    mutating func bytes(_ length: Int) throws -> Data.SubSequence {
      try check(length)
      let start = data.startIndex + position
      position += length
      return data[start..<(start + length)]
    }

    /** Skipping past the end of the file fails on the next read, like the web `GifCursor`. */
    mutating func skip(_ length: Int) {
      position += length
    }

    private func check(_ length: Int) throws {
      if position < 0 || length < 0 || position > data.count || length > data.count - position {
        throw TruncatedGifException()
      }
    }
  }
}
