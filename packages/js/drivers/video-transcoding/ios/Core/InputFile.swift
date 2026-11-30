import Foundation

/**
 * A source file resolved from a `file://` URL or an absolute path. iOS image pickers return
 * `file://` copies in the app cache, so no `content://`-style copy path is needed.
 */
public final class InputFile {
  public let url: URL
  public let data: Data

  public var byteSize: Int {
    data.count
  }

  private init(url: URL, data: Data) {
    self.url = url
    self.data = data
  }

  /** Opens [uri], enforcing [maxSourceBytes] before reading the file. */
  public static func open(_ uri: String, maxSourceBytes: Int64) throws -> InputFile {
    let url = try self.url(for: uri)
    return InputFile(url: url, data: try read(url, maxSourceBytes: maxSourceBytes))
  }

  /** Opens [uri] and closes the resolved file when [block] returns. */
  public static func withOpen<T>(
    _ uri: String,
    maxSourceBytes: Int64,
    _ block: (InputFile) throws -> T
  ) throws -> T {
    let input = try open(uri, maxSourceBytes: maxSourceBytes)
    defer { input.close() }
    return try block(input)
  }

  /** Releases any temporary state. Files passed in by the caller are owned by the caller. */
  public func close() {}

  /** Resolves a `file://` URL or absolute path, rejecting any other URI scheme. */
  public static func url(for uri: String) throws -> URL {
    if uri.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      throw decodeFailed("The source URI is empty.")
    }

    let url: URL
    if uri.hasPrefix("file:") {
      guard let parsed = URL(string: uri), parsed.isFileURL else {
        throw decodeFailed("Couldn't read \(uri).")
      }
      url = parsed
    } else if uri.hasPrefix("/") {
      url = URL(fileURLWithPath: uri)
    } else {
      throw decodeFailed("Couldn't read \(uri) (unsupported URI scheme).")
    }

    let path = url.path
    if path.isEmpty {
      throw decodeFailed("Couldn't read \(uri).")
    }
    var isDirectory: ObjCBool = false
    guard FileManager.default.fileExists(atPath: path, isDirectory: &isDirectory),
      !isDirectory.boolValue
    else {
      throw decodeFailed("Couldn't read \(uri).")
    }
    return url
  }

  /** Reads [url] in full, rejecting files larger than [maxSourceBytes]. */
  public static func read(_ url: URL, maxSourceBytes: Int64) throws -> Data {
    let length: Int64
    do {
      let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
      length = (attributes[.size] as? NSNumber)?.int64Value ?? 0
    } catch {
      throw decodeFailed("Couldn't read \(url.lastPathComponent).", cause: error)
    }
    if length > maxSourceBytes {
      throw sourceTooLarge(bytes: length, maxSourceBytes: maxSourceBytes)
    }

    let data: Data
    do {
      data = try Data(contentsOf: url, options: .mappedIfSafe)
    } catch {
      throw decodeFailed("Couldn't read \(url.lastPathComponent).", cause: error)
    }
    if Int64(data.count) > maxSourceBytes {
      throw sourceTooLarge(bytes: Int64(data.count), maxSourceBytes: maxSourceBytes)
    }
    return data
  }
}
