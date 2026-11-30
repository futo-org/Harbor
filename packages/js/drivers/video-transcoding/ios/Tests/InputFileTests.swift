import Foundation
import XCTest

@testable import HarborVideoTranscodingCore

final class InputFileTests: XCTestCase {
  func testReadsTheWholeFile() throws {
    let file = try temporaryFile([1, 2, 3, 4, 5])
    XCTAssertEqual(
      try InputFile.read(file, maxSourceBytes: 5),
      Data([1, 2, 3, 4, 5])
    )
  }

  func testOpensFileURLsAndAbsolutePaths() throws {
    let file = try temporaryFile([1, 2, 3, 4, 5])

    let fromURL = try InputFile.open(file.absoluteString, maxSourceBytes: 5)
    XCTAssertEqual(fromURL.byteSize, 5)
    XCTAssertEqual(fromURL.data, Data([1, 2, 3, 4, 5]))

    let fromPath = try InputFile.open(file.path, maxSourceBytes: 5)
    XCTAssertEqual(fromPath.data, Data([1, 2, 3, 4, 5]))
  }

  func testRejectsFilesOverTheLimit() throws {
    let file = try temporaryFile(Array(repeating: 0, count: 11))
    XCTAssertThrowsError(try InputFile.read(file, maxSourceBytes: 10)) { error in
      XCTAssertEqual((error as? TranscodeException)?.code, .sourceTooLarge)
    }
    XCTAssertThrowsError(try InputFile.open(file.absoluteString, maxSourceBytes: 10)) { error in
      XCTAssertEqual((error as? TranscodeException)?.code, .sourceTooLarge)
    }
  }

  func testRejectsUnsupportedSchemes() throws {
    XCTAssertThrowsError(
      try InputFile.open("https://example.com/four-colors.gif", maxSourceBytes: 50_000_000)
    ) { error in
      XCTAssertEqual((error as? TranscodeException)?.code, .decodeFailed)
    }
    XCTAssertThrowsError(
      try InputFile.open("ph://asset-id", maxSourceBytes: 50_000_000)
    ) { error in
      XCTAssertEqual((error as? TranscodeException)?.code, .decodeFailed)
    }
  }

  func testRejectsMissingFiles() throws {
    let url = FileManager.default.temporaryDirectory
      .appendingPathComponent("missing-\(UUID().uuidString).gif")
    XCTAssertThrowsError(try InputFile.open(url.path, maxSourceBytes: 50_000_000)) { error in
      XCTAssertEqual((error as? TranscodeException)?.code, .decodeFailed)
    }
  }

  private func temporaryFile(_ bytes: [UInt8]) throws -> URL {
    let url = FileManager.default.temporaryDirectory
      .appendingPathComponent("video-transcoding-test-\(UUID().uuidString).gif")
    try Data(bytes).write(to: url)
    addTeardownBlock {
      try? FileManager.default.removeItem(at: url)
    }
    return url
  }
}
