import AVFoundation
import CoreMedia
import CoreVideo
import Foundation
import ImageIO
import XCTest

@testable import HarborVideoTranscodingCore

final class H264Mp4WriterTests: XCTestCase {
  private var directory: URL!

  override func setUpWithError() throws {
    directory = FileManager.default.temporaryDirectory
      .appendingPathComponent("video-transcoding-tests-\(UUID().uuidString)", isDirectory: true)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
  }

  override func tearDownWithError() throws {
    guard let directory else {
      return
    }
    // Opt-in: keep encoded output for visual inspection (pulled off-device).
    if ProcessInfo.processInfo.environment["KEEP_TEST_OUTPUT"] == "1" {
      let documents = try FileManager.default.url(
        for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true
      )
      let name = name.components(separatedBy: " ").last?
        .trimmingCharacters(in: CharacterSet(charactersIn: "]")) ?? UUID().uuidString
      let kept = documents.appendingPathComponent("test-output/\(name)", isDirectory: true)
      try? FileManager.default.removeItem(at: kept)
      try FileManager.default.createDirectory(
        at: kept.deletingLastPathComponent(), withIntermediateDirectories: true
      )
      try FileManager.default.moveItem(at: directory, to: kept)
      return
    }
    try? FileManager.default.removeItem(at: directory)
  }

  func testEncodesTheFixtureToAnMp4WithScheduledTimestamps() throws {
    let result = try encode("four-colors.gif", frames: fourColorFrames)

    XCTAssertTrue(FileManager.default.fileExists(atPath: result.outputURL.path))
    XCTAssertTrue(FileManager.default.fileExists(atPath: result.thumbnailURL.path))
    XCTAssertGreaterThan(result.byteSize, 0)

    let (asset, track) = try tracks(in: result.outputURL)
    XCTAssertEqual(track.naturalSize.width, 64)
    XCTAssertEqual(track.naturalSize.height, 48)

    let format = try videoFormat(of: track)
    XCTAssertEqual(CMFormatDescriptionGetMediaSubType(format), kCMVideoCodecType_H264)
    assertConstrainedBaseline(format)

    let timing = try readTiming(asset, track)
    XCTAssertEqual(timing.map { $0.0 }, [0, 100_000, 200_000, 400_000])
    XCTAssertEqual(timing.map { $0.1 }, [100_000, 100_000, 200_000, 100_000])
    XCTAssertEqual(CMTimeGetSeconds(asset.duration), 0.5, accuracy: 0.001)

    let decoded = try decodedPixels(asset, track, coordinates: [(32, 24)])
    XCTAssertEqual(decoded.count, 4)
    let expected: [(UInt8, UInt8, UInt8)] = [
      (255, 0, 0),
      (0, 255, 0),
      (0, 0, 255),
      (255, 255, 255),
    ]
    for (index, colors) in decoded.enumerated() {
      guard let color = colors.first else {
        XCTFail("Frame \(index) has no center pixel.")
        continue
      }
      assertColor(color, near: expected[index], "Frame \(index) center")
    }

    let thumbnail = try thumbnailImage(at: result.thumbnailURL)
    XCTAssertEqual(thumbnail.width, 64)
    XCTAssertEqual(thumbnail.height, 48)
    assertColor(
      try imagePixel(thumbnail, x: 32, y: 24),
      near: (255, 0, 0),
      "Thumbnail center"
    )
  }

  func testFlattensTransparentPixelsToBlack() throws {
    let result = try encode("transparent.gif", frames: [
      ScheduledFrame(sourceFrameIndex: 0, timestampUs: 0, durationUs: 150_000),
      ScheduledFrame(sourceFrameIndex: 1, timestampUs: 150_000, durationUs: 150_000),
    ])

    let (asset, track) = try tracks(in: result.outputURL)
    let decoded = try decodedPixels(asset, track, coordinates: [
      (0, 0),
      (63, 0),
      (0, 47),
      (63, 47),
      (16, 16),
    ])
    guard let first = decoded.first else {
      XCTFail("The video has no frames.")
      return
    }

    for (index, corner) in first.prefix(4).enumerated() {
      assertNearBlack(corner, "Corner \(index)")
    }
    if first.count == 5 {
      assertColor(first[4], near: (0, 0, 255), "Transparent fixture's blue square")
    }
  }

  func testKeepsAsymmetricFramesUpright() throws {
    let result = try encode("orientation.gif", frames: [
      ScheduledFrame(sourceFrameIndex: 0, timestampUs: 0, durationUs: 100_000),
    ])

    let (asset, track) = try tracks(in: result.outputURL)
    let decoded = try decodedPixels(asset, track, coordinates: [(32, 8), (32, 40)])
    guard let first = decoded.first, first.count == 2 else {
      XCTFail("The video has no frame.")
      return
    }

    assertColor(first[0], near: (255, 0, 0), "Top half")
    assertColor(first[1], near: (0, 0, 255), "Bottom half")
  }

  func testRepeatedEncodesSucceed() throws {
    for _ in 0..<2 {
      let result = try encode("four-colors.gif", frames: fourColorFrames)
      XCTAssertTrue(FileManager.default.fileExists(atPath: result.outputURL.path))
      XCTAssertTrue(FileManager.default.fileExists(atPath: result.thumbnailURL.path))
      XCTAssertGreaterThan(result.byteSize, 0)
    }
  }

  func testCompositesTransparentPixelsOntoBlack() throws {
    let decoder = try GifFrameDecoder(url: TestFixtures.url("transparent.gif"))
    var images: [CGImage] = []
    try decoder.forEachScheduledFrame([
      ScheduledFrame(sourceFrameIndex: 0, timestampUs: 0, durationUs: 150_000),
    ]) { images.append($0) }

    XCTAssertEqual(images.count, 1)
    guard let image = images.first else {
      return
    }
    for (x, y) in [(0, 0), (63, 0), (0, 47), (63, 47)] {
      assertNearBlack(try imagePixel(image, x: x, y: y), "Corner \(x),\(y)")
    }
    assertColor(try imagePixel(image, x: 16, y: 16), near: (0, 0, 255), "Blue square")
  }

  func testCompositesAsymmetricFramesUpright() throws {
    let decoder = try GifFrameDecoder(url: TestFixtures.url("orientation.gif"))
    var images: [CGImage] = []
    try decoder.forEachScheduledFrame([
      ScheduledFrame(sourceFrameIndex: 0, timestampUs: 0, durationUs: 100_000),
    ]) { images.append($0) }

    guard let image = images.first else {
      XCTFail("The GIF has no frame.")
      return
    }
    assertColor(try imagePixel(image, x: 32, y: 8), near: (255, 0, 0), "Top half")
    assertColor(try imagePixel(image, x: 32, y: 40), near: (0, 0, 255), "Bottom half")
  }

  func testCompositesPartialFramesWithDisposal() throws {
    let decoder = try GifFrameDecoder(url: TestFixtures.url("partial-frames.gif"))
    var images: [CGImage] = []
    try decoder.forEachScheduledFrame([
      ScheduledFrame(sourceFrameIndex: 0, timestampUs: 0, durationUs: 100_000),
      ScheduledFrame(sourceFrameIndex: 1, timestampUs: 100_000, durationUs: 100_000),
      ScheduledFrame(sourceFrameIndex: 2, timestampUs: 200_000, durationUs: 100_000),
    ]) { images.append($0) }

    XCTAssertEqual(images.count, 3)
    guard images.count == 3 else {
      return
    }
    assertColor(try imagePixel(images[1], x: 60, y: 44), near: (255, 0, 0), "Frame 1 background")
    assertColor(try imagePixel(images[1], x: 32, y: 24), near: (0, 0, 255), "Frame 1 partial square")
    assertNearBlack(
      try imagePixel(images[2], x: 32, y: 24),
      "Frame 2 restores the previous frame's rect to black"
    )
    assertColor(try imagePixel(images[2], x: 16, y: 16), near: (0, 255, 0), "Frame 2 partial square")
  }

  func testEncodesPartialFramesWithDisposal() throws {
    let result = try encode("partial-frames.gif", frames: [
      ScheduledFrame(sourceFrameIndex: 0, timestampUs: 0, durationUs: 100_000),
      ScheduledFrame(sourceFrameIndex: 1, timestampUs: 100_000, durationUs: 100_000),
      ScheduledFrame(sourceFrameIndex: 2, timestampUs: 200_000, durationUs: 100_000),
    ])

    let (asset, track) = try tracks(in: result.outputURL)
    let decoded = try decodedPixels(asset, track, coordinates: [
      (60, 44),
      (32, 24),
      (16, 16),
    ])
    XCTAssertEqual(decoded.count, 3)
    guard decoded.count == 3 else {
      return
    }
    assertColor(decoded[1][0], near: (255, 0, 0), "Frame 1 background")
    assertColor(decoded[1][1], near: (0, 0, 255), "Frame 1 partial square")
    assertNearBlack(decoded[2][1], "Frame 2 background disposal")
    assertColor(decoded[2][2], near: (0, 255, 0), "Frame 2 partial square")
  }

  func testRejectsEmptySchedule() throws {
    assertEncodeFailed {
      try encode("four-colors.gif", frames: [])
    }
  }

  func testRejectsOddOutputDimensions() throws {
    assertEncodeFailed {
      try encode("four-colors.gif", frames: fourColorFrames, width: 63)
    }
  }

  func testRejectsNonPositiveBitrate() throws {
    assertEncodeFailed {
      try encode("four-colors.gif", frames: fourColorFrames, bitrate: 0)
    }
  }

  func testRejectsOutOfRangeSourceFrame() throws {
    assertEncodeFailed {
      try encode("four-colors.gif", frames: [
        ScheduledFrame(sourceFrameIndex: 99, timestampUs: 0, durationUs: 100_000),
      ])
    }
  }

  func testRejectsNonIncreasingTimestamps() throws {
    assertEncodeFailed {
      try encode("four-colors.gif", frames: [
        ScheduledFrame(sourceFrameIndex: 0, timestampUs: 100_000, durationUs: 100_000),
        ScheduledFrame(sourceFrameIndex: 1, timestampUs: 100_000, durationUs: 100_000),
      ])
    }
  }

  func testRejectsNonGifSources() throws {
    let file = directory.appendingPathComponent("not-a-gif.gif")
    try Data([0, 1, 2, 3, 4, 5]).write(to: file)

    XCTAssertThrowsError(
      try H264Mp4Writer.encode(
        sourceURL: file,
        outputDirectory: directory,
        outputWidth: 64,
        outputHeight: 48,
        bitrate: 500_000,
        frames: [ScheduledFrame(sourceFrameIndex: 0, timestampUs: 0, durationUs: 100_000)]
      )
    ) { error in
      XCTAssertEqual((error as? TranscodeException)?.code, .decodeFailed)
    }
  }

  private var fourColorFrames: [ScheduledFrame] {
    [
      ScheduledFrame(sourceFrameIndex: 0, timestampUs: 0, durationUs: 100_000),
      ScheduledFrame(sourceFrameIndex: 1, timestampUs: 100_000, durationUs: 100_000),
      ScheduledFrame(sourceFrameIndex: 2, timestampUs: 200_000, durationUs: 200_000),
      ScheduledFrame(sourceFrameIndex: 3, timestampUs: 400_000, durationUs: 100_000),
    ]
  }

  private func encode(
    _ fixture: String,
    frames: [ScheduledFrame],
    width: Int = 64,
    height: Int = 48,
    bitrate: Int = 500_000
  ) throws -> EncodeResult {
    try H264Mp4Writer.encode(
      sourceURL: TestFixtures.url(fixture),
      outputDirectory: directory,
      outputWidth: width,
      outputHeight: height,
      bitrate: bitrate,
      frames: frames
    )
  }

  private func assertEncodeFailed(
    file: StaticString = #filePath,
    line: UInt = #line,
    _ body: () throws -> EncodeResult
  ) {
    XCTAssertThrowsError(try body(), file: file, line: line) { error in
      XCTAssertEqual(
        (error as? TranscodeException)?.code,
        .encodeFailed,
        file: file,
        line: line
      )
    }
  }

  private func tracks(in url: URL) throws -> (AVURLAsset, AVAssetTrack) {
    let asset = AVURLAsset(url: url)
    let videoTracks = asset.tracks(withMediaType: .video)
    XCTAssertEqual(videoTracks.count, 1)
    XCTAssertTrue(asset.tracks(withMediaType: .audio).isEmpty)
    guard let track = videoTracks.first else {
      throw TestError.missingTrack
    }
    return (asset, track)
  }

  private func videoFormat(of track: AVAssetTrack) throws -> CMFormatDescription {
    XCTAssertEqual(track.formatDescriptions.count, 1)
    guard let format = track.formatDescriptions.first else {
      throw TestError.missingTrack
    }
    return format as! CMFormatDescription
  }

  private func assertConstrainedBaseline(
    _ format: CMFormatDescription,
    file: StaticString = #filePath,
    line: UInt = #line
  ) {
    var pointer: UnsafePointer<UInt8>?
    var size = 0
    var count = 0
    let status = CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
      format,
      parameterSetIndex: 0,
      parameterSetPointerOut: &pointer,
      parameterSetSizeOut: &size,
      parameterSetCountOut: &count,
      nalUnitHeaderLengthOut: nil
    )
    XCTAssertEqual(status, noErr, file: file, line: line)
    guard let pointer, size >= 3 else {
      XCTFail("The H.264 SPS is missing.", file: file, line: line)
      return
    }
    XCTAssertEqual(pointer[1], 0x42, "profile_idc", file: file, line: line)
    XCTAssertEqual(
      pointer[2] & 0x40,
      0x40,
      "constraint_set1 should mark Constrained Baseline",
      file: file,
      line: line
    )
  }

  private func readTiming(
    _ asset: AVURLAsset,
    _ track: AVAssetTrack
  ) throws -> [(Int64, Int64)] {
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: nil)
    output.alwaysCopiesSampleData = false
    guard reader.canAdd(output) else {
      throw TestError.readerFailed
    }
    reader.add(output)
    guard reader.startReading() else {
      throw reader.error ?? TestError.readerFailed
    }

    var timing: [(Int64, Int64)] = []
    while let sample = output.copyNextSampleBuffer() {
      // Passthrough reads also return marker buffers with no samples (EditBoundary,
      // DrainAfterDecoding, EmptyMedia, ...); only real samples carry frame timing.
      guard CMSampleBufferGetNumSamples(sample) > 0 else {
        continue
      }
      timing.append((
        microseconds(CMSampleBufferGetPresentationTimeStamp(sample)),
        microseconds(CMSampleBufferGetDuration(sample))
      ))
    }
    if reader.status == .failed {
      throw reader.error ?? TestError.readerFailed
    }
    return timing
  }

  private func decodedPixels(
    _ asset: AVURLAsset,
    _ track: AVAssetTrack,
    coordinates: [(Int, Int)]
  ) throws -> [[(UInt8, UInt8, UInt8)]] {
    let reader = try AVAssetReader(asset: asset)
    let settings: [String: Any] = [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    ]
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: settings)
    output.alwaysCopiesSampleData = false
    guard reader.canAdd(output) else {
      throw TestError.readerFailed
    }
    reader.add(output)
    guard reader.startReading() else {
      throw reader.error ?? TestError.readerFailed
    }

    var frames: [[(UInt8, UInt8, UInt8)]] = []
    while let sample = output.copyNextSampleBuffer() {
      guard let buffer = CMSampleBufferGetImageBuffer(sample) else {
        throw TestError.missingPixelBuffer
      }
      frames.append(
        coordinates.map { coordinate in
          pixel(in: buffer, x: coordinate.0, y: coordinate.1)
        }
      )
    }
    if reader.status == .failed {
      throw reader.error ?? TestError.readerFailed
    }
    return frames
  }

  private func pixel(
    in buffer: CVPixelBuffer,
    x: Int,
    y: Int
  ) -> (UInt8, UInt8, UInt8) {
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(buffer) else {
      return (0, 0, 0)
    }
    let bytesPerRow = CVPixelBufferGetBytesPerRow(buffer)
    let pointer = base.assumingMemoryBound(to: UInt8.self)
      .advanced(by: y * bytesPerRow + x * 4)
    return (pointer[2], pointer[1], pointer[0])
  }

  private func thumbnailImage(at url: URL) throws -> CGImage {
    guard
      let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else {
      throw TestError.missingThumbnail
    }
    return image
  }

  private func imagePixel(
    _ image: CGImage,
    x: Int,
    y: Int
  ) throws -> (UInt8, UInt8, UInt8) {
    let width = image.width
    let height = image.height
    let colorSpace = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
    let bitmapInfo =
      CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    guard
      let context = CGContext(
        data: nil,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: width * 4,
        space: colorSpace,
        bitmapInfo: bitmapInfo
      )
    else {
      throw TestError.missingPixelBuffer
    }
    context.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    guard let base = context.data else {
      throw TestError.missingPixelBuffer
    }
    let pointer = base.assumingMemoryBound(to: UInt8.self)
      .advanced(by: y * width * 4 + x * 4)
    return (pointer[2], pointer[1], pointer[0])
  }

  private func microseconds(_ time: CMTime) -> Int64 {
    guard time.isValid, time.isNumeric else {
      return -1
    }
    return Int64((CMTimeGetSeconds(time) * 1_000_000).rounded())
  }

  private func assertNearBlack(
    _ color: (UInt8, UInt8, UInt8),
    _ message: String,
    file: StaticString = #filePath,
    line: UInt = #line
  ) {
    let error = max(Int(color.0), Int(color.1), Int(color.2))
    XCTAssertLessThan(error, 24, "\(message) should be near black, got \(color)", file: file, line: line)
  }

  private func assertColor(
    _ actual: (UInt8, UInt8, UInt8),
    near expected: (UInt8, UInt8, UInt8),
    _ message: String,
    file: StaticString = #filePath,
    line: UInt = #line
  ) {
    let error = max(
      abs(Int(actual.0) - Int(expected.0)),
      abs(Int(actual.1) - Int(expected.1)),
      abs(Int(actual.2) - Int(expected.2))
    )
    XCTAssertLessThan(
      error,
      24,
      "\(message): \(actual) should be near \(expected)",
      file: file,
      line: line
    )
  }

  private enum TestError: Error {
    case missingTrack
    case readerFailed
    case missingPixelBuffer
    case missingThumbnail
  }
}
