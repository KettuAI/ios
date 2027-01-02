import Foundation

/// An artifact's files as its origin serves them, the way the desktop serves them: each version's
/// files under `/_kettu/v/<n>/`, so a page's relative paths stay in its version, and nothing else
/// but Kettu's own reserved paths.
public enum ArtifactPaths {
  /// The page an artifact opens on.
  public static let entry = "index.html"
  /// A canvas document, the entry of a canvas made of a file per page.
  public static let canvas = "canvas.json"
  /// Kettu's own paths start with it, so no artifact file may.
  public static let reserved = "_kettu"

  private static let versionPrefix = "\(reserved)/v/"

  /// A file of a version a request asks for.
  public struct Served: Hashable, Sendable {
    /// One page of an older canvas, by its group, 0 outside any, and its place there from 1.
    public struct Page: Hashable, Sendable {
      public var group: Int
      public var index: Int
    }

    public var version: Int
    public var path: String
    /// For an older canvas's entry page alone: one of its pages, shown by itself.
    public var page: Page?
  }

  /// The path of a version's file on its origin, escaped for a URL, from its root.
  public static func urlPath(version: Int, path: String = entry) -> String {
    let escaped = path.split(separator: "/", omittingEmptySubsequences: false).map {
      $0.addingPercentEncoding(withAllowedCharacters: segment) ?? ""
    }
    return "/\(versionPrefix)\(version)/\(escaped.joined(separator: "/"))"
  }

  /// What a URL's path, as escaped in it, and its query ask for: a version's file, a folder's
  /// path standing for the `index.html` in it. Nil for any path that names no file of a version.
  public static func served(percentEncodedPath: String, query: [URLQueryItem]) -> Served? {
    guard percentEncodedPath.hasPrefix("/"),
      let decoded = String(percentEncodedPath.dropFirst()).removingPercentEncoding,
      decoded.hasPrefix(versionPrefix)
    else { return nil }
    let after = decoded.dropFirst(versionPrefix.count)
    guard let slash = after.firstIndex(of: "/"), after[..<slash].wholeMatch(of: /[1-9][0-9]{0,8}/) != nil,
      let version = Int(after[..<slash])
    else { return nil }
    let rest = String(after[after.index(after: slash)...])
    let path = rest.isEmpty || rest.hasSuffix("/") ? rest + entry : rest
    guard pathProblem(path) == nil else { return nil }
    var served = Served(version: version, path: path)
    let pages = query.filter { $0.name == "page" }
    guard pages.count <= 1 else { return nil }
    if let raw = pages.first?.value {
      guard path == entry, let match = raw.wholeMatch(of: /(0|[1-9][0-9]{0,3})\.([1-9][0-9]{0,3})/),
        let group = Int(match.1), let index = Int(match.2)
      else { return nil }
      served.page = Served.Page(group: group, index: index)
    }
    return served
  }

  /// Why `path` cannot be an artifact file's path, or nil when it may be one.
  static func pathProblem(_ path: String) -> String? {
    if path.isEmpty || path.count > 512 { return "length" }
    if path.hasPrefix("/") || path.hasPrefix(reserved) { return "root" }
    for scalar in path.unicodeScalars where scalar.value < 0x20 || scalar.value == 0x7F || scalar == "\\" {
      return "character"
    }
    for segment in path.split(separator: "/", omittingEmptySubsequences: false)
    where segment.isEmpty || segment == "." || segment == ".." {
      return "segment"
    }
    return nil
  }

  /// The type a file is served with, by its extension; an unknown one is plain bytes.
  public static func contentType(_ path: String) -> String {
    let name = path.split(separator: "/").last.map(String.init) ?? path
    guard let dot = name.lastIndex(of: "."), dot > name.startIndex else { return "application/octet-stream" }
    return types[name[name.index(after: dot)...].lowercased()] ?? "application/octet-stream"
  }

  public static func isHTML(_ path: String) -> Bool { contentType(path).hasPrefix("text/html") }

  /// The answer to a request for `file`, by the desktop's rules in `byte-range.ts`: the part its `Range` header names,
  /// or all of it for no header, a malformed one, several parts, or a request with `If-Range` (this origin sends no
  /// validator that could match, RFC 9110 §13.1.5). The system's player asks for an MP4 or a sound by parts, and plays
  /// nothing unless the answer tells the file's size.
  public static func answer(
    _ file: Data, range: String?, ifRange: String? = nil
  ) -> (status: Int, headers: [String: String], body: Data) {
    let size = file.count
    func answer(_ status: Int, _ bytes: Range<Int>, _ place: String? = nil) -> (Int, [String: String], Data) {
      var headers = ["Accept-Ranges": "bytes", "Content-Length": "\(bytes.count)"]
      headers["Content-Range"] = place.map { "bytes \($0)/\(size)" }
      return (status, headers, file.dropFirst(bytes.lowerBound).prefix(bytes.count))
    }
    guard ifRange == nil, let range, let asked = rangePart(range) else { return answer(200, 0..<size) }
    // Digits compare as written, so any length compares exactly; a part that ends before it starts names none.
    let (from, to, whole) = (plain(asked.from), plain(asked.to), plain(String(size)))
    if !asked.to.isEmpty, less(to, from) { return answer(200, 0..<size) }
    if asked.from.isEmpty {
      // A suffix: the last `to` bytes, or all of them when `to` reaches past the start; `-0` has none.
      let suffix = Int(asked.to) ?? .max
      let start = suffix < size ? size - suffix : 0
      guard start < size else { return answer(416, 0..<0, "*") }
      return answer(206, start..<size, "\(start)-\(size - 1)")
    }
    // A start at or past the end has nothing to give; a missing or unreadable end reaches past it.
    guard less(from, whole) else { return answer(416, 0..<0, "*") }
    let start = Int(asked.from) ?? 0
    let end = min(Int(asked.to) ?? .max, size - 1)
    return answer(206, start..<end + 1, "\(start)-\(end)")
  }

  /// The two sides of a single-part `bytes=` range header, trimmed of ASCII whitespace: `bytes=from-to`, `bytes=from-`
  /// or `bytes=-to`, each side ASCII digits and at least one side given. Anything else is nil, so another unit,
  /// several parts or stray characters get the whole file. The header is walked once from left to right and never
  /// backtracks, so even a long crafted header costs only its own length.
  private static func rangePart(_ header: String) -> (from: String, to: String)? {
    let bytes = Array(header.utf8)
    func isSpace(_ byte: UInt8) -> Bool { byte == 0x20 || byte == 0x09 || (byte >= 0x0A && byte <= 0x0D) }
    func isDigit(_ byte: UInt8) -> Bool { byte >= 0x30 && byte <= 0x39 }
    var low = 0
    var high = bytes.count
    while low < high, isSpace(bytes[low]) { low += 1 }
    while high > low, isSpace(bytes[high - 1]) { high -= 1 }
    let prefix = Array("bytes=".utf8)
    guard high - low > prefix.count else { return nil }
    for (offset, expected) in prefix.enumerated() {
      let byte = bytes[low + offset]
      // ASCII case-insensitive: letters fold to lower case, `=` stays as it is.
      let folded = byte >= 0x41 && byte <= 0x5A ? byte + 0x20 : byte
      guard folded == expected else { return nil }
    }
    let after = low + prefix.count
    var dash = -1
    for index in after..<high where bytes[index] == 0x2D {
      guard dash < 0 else { return nil }
      dash = index
    }
    guard dash >= 0 else { return nil }
    func digits(_ range: Range<Int>) -> String? {
      var start = range.lowerBound
      var end = range.upperBound
      while start < end, isSpace(bytes[start]) { start += 1 }
      while end > start, isSpace(bytes[end - 1]) { end -= 1 }
      guard bytes[start..<end].allSatisfy({ isDigit($0) }) else { return nil }
      return String(decoding: bytes[start..<end], as: UTF8.self)
    }
    guard let from = digits(after..<dash), let to = digits((dash + 1)..<high),
      !(from.isEmpty && to.isEmpty)
    else { return nil }
    return (from, to)
  }

  /// Decimal digits as written without leading zeros, so numbers too long for `Int` still compare exactly.
  private static func plain(_ digits: String) -> ArraySlice<UInt8> {
    let bytes = Array(digits.utf8)
    return bytes[(bytes.firstIndex { $0 != 0x30 } ?? bytes.endIndex)...]
  }

  /// Whether `a` is less than `b`, both as `plain(_:)` gives them.
  private static func less(_ a: ArraySlice<UInt8>, _ b: ArraySlice<UInt8>) -> Bool {
    a.count == b.count ? a.lexicographicallyPrecedes(b) : a.count < b.count
  }

  private static let segment = CharacterSet.urlPathAllowed.subtracting(CharacterSet(charactersIn: "/?#"))

  private static let types: [String: String] = [
    "html": "text/html; charset=utf-8", "htm": "text/html; charset=utf-8", "css": "text/css; charset=utf-8",
    "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8",
    "json": "application/json; charset=utf-8", "map": "application/json; charset=utf-8",
    "webmanifest": "application/manifest+json; charset=utf-8", "txt": "text/plain; charset=utf-8",
    "md": "text/markdown; charset=utf-8", "csv": "text/csv; charset=utf-8",
    "tsv": "text/tab-separated-values; charset=utf-8", "xml": "application/xml; charset=utf-8",
    "svg": "image/svg+xml", "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif",
    "webp": "image/webp", "avif": "image/avif", "bmp": "image/bmp", "ico": "image/x-icon", "woff": "font/woff",
    "woff2": "font/woff2", "ttf": "font/ttf", "otf": "font/otf", "mp3": "audio/mpeg", "wav": "audio/wav",
    "ogg": "audio/ogg", "m4a": "audio/mp4", "mp4": "video/mp4", "webm": "video/webm", "wasm": "application/wasm",
    "pdf": "application/pdf", "glb": "model/gltf-binary", "gltf": "model/gltf+json",
  ]
}
