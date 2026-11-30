import Foundation
import XCTest

@testable import HarborVideoTranscodingCore

enum TestFixtures {
  static func url(_ name: String) -> URL {
    guard
      let url = Bundle.module.url(
        forResource: name,
        withExtension: nil,
        subdirectory: "Fixtures"
      )
    else {
      fatalError("Missing test fixture \(name)")
    }
    return url
  }

  static func data(_ name: String) throws -> Data {
    try Data(contentsOf: url(name))
  }
}

final class GifHeaderReaderTests: XCTestCase {
  func testReadsFourColorsFixture() throws {
    let header = try GifHeaderReader.parse(
      TestFixtures.data("four-colors.gif"),
      maxSourceFrames: 500
    )

    XCTAssertEqual(header.byteSize, 489)
    XCTAssertEqual(header.canvasWidth, 64)
    XCTAssertEqual(header.canvasHeight, 48)
    XCTAssertEqual(header.frames.map(\.delayMs), [100, 100, 200, 100])
    XCTAssertEqual(header.frames.count, 4)
    for frame in header.frames {
      XCTAssertEqual(frame.left, 0)
      XCTAssertEqual(frame.top, 0)
      XCTAssertEqual(frame.width, 64)
      XCTAssertEqual(frame.height, 48)
    }
  }

  func testReadsTransparentFixture() throws {
    let header = try GifHeaderReader.parse(
      TestFixtures.data("transparent.gif"),
      maxSourceFrames: 500
    )

    XCTAssertEqual(header.byteSize, 265)
    XCTAssertEqual(header.canvasWidth, 64)
    XCTAssertEqual(header.canvasHeight, 48)
    XCTAssertEqual(header.frames.map(\.delayMs), [150, 150])
    XCTAssertEqual(header.frames.count, 2)
    XCTAssertTrue(header.frames[0].hasTransparency)
  }

  func testReadsMuybridgeFixture() throws {
    let header = try GifHeaderReader.parse(
      TestFixtures.data("muybridge-race-horse.gif"),
      maxSourceFrames: 500
    )

    XCTAssertEqual(header.byteSize, 568_203)
    XCTAssertEqual(header.canvasWidth, 300)
    XCTAssertEqual(header.canvasHeight, 200)
    XCTAssertEqual(header.frames.count, 15)
    XCTAssertEqual(header.frames.map(\.delayMs), Array(repeating: 100, count: 15))
  }

  func testReadsOrientationFixture() throws {
    let header = try GifHeaderReader.parse(
      TestFixtures.data("orientation.gif"),
      maxSourceFrames: 500
    )

    XCTAssertEqual(header.canvasWidth, 64)
    XCTAssertEqual(header.canvasHeight, 48)
    XCTAssertEqual(header.frames.count, 1)
  }

  func testReadsPartialFrameFixture() throws {
    let header = try GifHeaderReader.parse(
      TestFixtures.data("partial-frames.gif"),
      maxSourceFrames: 500
    )

    XCTAssertEqual(header.byteSize, 199)
    XCTAssertEqual(header.canvasWidth, 64)
    XCTAssertEqual(header.canvasHeight, 48)
    XCTAssertEqual(header.frames.map(\.delayMs), [100, 100, 100])
    XCTAssertEqual(header.frames.count, 3)
    XCTAssertEqual(header.frames[0].disposal, .none)
    XCTAssertEqual(header.frames[1].left, 24)
    XCTAssertEqual(header.frames[1].top, 16)
    XCTAssertEqual(header.frames[1].width, 16)
    XCTAssertEqual(header.frames[1].height, 16)
    XCTAssertEqual(header.frames[1].disposal, .restoreBackground)
    XCTAssertEqual(header.frames[2].left, 8)
    XCTAssertEqual(header.frames[2].top, 8)
  }

  func testRejectsNonGifSignature() throws {
    let error = try assertDecodeFailure(Data([0, 1, 2, 3, 4, 5]))
    XCTAssertEqual(error.code, .decodeFailed)
  }

  func testRejectsATruncatedHeader() throws {
    let bytes = try TestFixtures.data("four-colors.gif")
    let error = try assertDecodeFailure(Data(bytes.prefix(6)))
    XCTAssertEqual(error.code, .decodeFailed)
  }

  func testRejectsTruncationBeforeTheFirstFrame() throws {
    let bytes = try TestFixtures.data("four-colors.gif")
    let error = try assertDecodeFailure(Data(bytes.prefix(12)))
    XCTAssertEqual(error.code, .decodeFailed)
  }

  func testAcceptsTruncationAfterAFrame() throws {
    let bytes = try TestFixtures.data("four-colors.gif")
    let header = try GifHeaderReader.parse(
      Data(bytes.prefix(148)),
      maxSourceFrames: 500
    )

    XCTAssertEqual(header.frames.count, 1)
    XCTAssertEqual(header.frames[0].delayMs, 100)
  }

  func testRejectsMoreFramesThanTheLimit() throws {
    let bytes = try TestFixtures.data("four-colors.gif")
    XCTAssertThrowsError(
      try GifHeaderReader.parse(bytes, maxSourceFrames: 2)
    ) { error in
      XCTAssertEqual((error as? TranscodeException)?.code, .sourceTooManyFrames)
    }
  }

  private func assertDecodeFailure(_ data: Data) throws -> TranscodeException {
    do {
      _ = try GifHeaderReader.parse(data, maxSourceFrames: 500)
      XCTFail("Expected the GIF header to be rejected.")
      throw TranscodeException(.decodeFailed, "unreachable")
    } catch let error as TranscodeException {
      return error
    }
  }
}
