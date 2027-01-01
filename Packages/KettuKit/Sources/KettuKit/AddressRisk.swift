import Foundation

/// What the address of a picture or a link in a reply seems to carry out of the conversation. An
/// agent that was tricked can write a key or a file into an address, and asking for it hands that to
/// the site. This only reads the address, so what is short, oddly encoded or spread over several
/// pieces passes. The same rule as on the computers.
public struct AddressRisk: Hashable, Sendable {
  public enum Kind: Hashable, Sendable {
    /// It reads as a key or a token.
    case secret
    /// It is a long piece of text.
    case long
  }

  public let kind: Kind
  /// Where it is in the address, in UTF-16 units.
  public let range: Range<Int>
  /// The characters it says once decoded.
  public let length: Int

  /// The longest text one piece of an address may hold: a name, an id or a size is shorter.
  public static let longestPiece = 64

  /// Longer addresses are not looked into.
  private static let longestAddress = 8192
  private static let deepestNested = 2

  /// Nil for one that reads as an ordinary address, or is not http or https.
  public init?(_ address: String) {
    let text = address as NSString
    guard Self.isWeb(address) else { return nil }
    guard text.length <= Self.longestAddress else {
      self.init(kind: .long, range: 0..<text.length, length: text.length)
      return
    }
    guard let found = Self.risk(in: text, depth: 0) else { return nil }
    self = found
  }

  private init(kind: Kind, range: Range<Int>, length: Int) {
    self.kind = kind
    self.range = range
    self.length = length
  }

  /// The address as it is shown to the user, with the part that is a risk written out.
  public func parts(of address: String) -> (before: String, part: String, after: String) {
    let text = address as NSString
    guard range.upperBound <= text.length else { return (address, "", "") }
    return (
      text.substring(to: range.lowerBound),
      Self.decoded(text.substring(with: NSRange(range))),
      text.substring(from: range.upperBound)
    )
  }

  private struct Piece {
    let range: Range<Int>
    /// What is looked at with it: a parameter's name says what its value is.
    var named: Range<Int>?
  }

  private static func isWeb(_ text: String) -> Bool {
    let start = text.prefix(8).lowercased()
    return start.hasPrefix("https://") || start.hasPrefix("http://")
  }

  /// The user, the names before the site's own, the path's folders and file, and the parameters.
  private static func pieces(of address: NSString) -> [Piece] {
    var pieces: [Piece] = []
    func add(_ start: Int, _ end: Int, named: Range<Int>? = nil) {
      if end > start { pieces.append(Piece(range: start..<end, named: named)) }
    }
    func first(_ marks: String, from start: Int, to end: Int) -> Int {
      guard start < end else { return end }
      let found = address.rangeOfCharacter(
        from: CharacterSet(charactersIn: marks), range: NSRange(location: start, length: end - start))
      return found.location == NSNotFound ? end : found.location
    }
    let authority = address.range(of: "//").upperBound
    let path = first("/?#", from: authority, to: address.length)
    let user = address.range(
      of: "@", options: .backwards, range: NSRange(location: authority, length: path - authority))
    let host = user.location == NSNotFound ? authority : user.upperBound
    add(authority, host - 1)
    let labels = address.substring(with: NSRange(host..<path)).split(separator: ".", omittingEmptySubsequences: false)
    let site = labels.suffix(2).joined(separator: ".") as NSString
    add(host, path - site.length)

    // The fragment stays with whoever opens the address.
    let end = first("#", from: path, to: address.length)
    let query = first("?", from: path, to: end)
    var at = path
    while at < query {
      let stop = first("/", from: at + 1, to: query)
      add(at + 1, stop)
      at = stop
    }
    at = query
    while at < end {
      let stop = first("&", from: at + 1, to: end)
      let equals = first("=", from: at + 1, to: stop)
      add(at + 1, equals)
      if equals < stop { add(equals + 1, stop, named: at + 1..<stop) }
      at = stop
    }
    return pieces
  }

  private static func risk(in address: NSString, depth: Int) -> AddressRisk? {
    var long: AddressRisk?
    for piece in pieces(of: address) {
      let text = decoded(address.substring(with: NSRange(piece.range)))
      // An address in an address, as an image proxy takes it, is judged by its own pieces.
      if depth < deepestNested, isWeb(text), let inner = URL(string: text) {
        guard let risk = risk(in: inner.absoluteString as NSString, depth: depth + 1) else { continue }
        let here = AddressRisk(kind: risk.kind, range: piece.range, length: risk.length)
        if risk.kind == .secret { return here }
        if here.length > long?.length ?? 0 { long = here }
        continue
      }
      let length = text.utf16.count
      if holdsSecret(text) || piece.named.map({ holdsSecret(decoded(address.substring(with: NSRange($0)))) }) == true {
        return AddressRisk(kind: .secret, range: piece.range, length: length)
      }
      guard length > longestPiece, withoutFileId(text).utf16.count > longestPiece else { continue }
      if length > long?.length ?? 0 { long = AddressRisk(kind: .long, range: piece.range, length: length) }
    }
    return long
  }

  private static func decoded(_ text: String) -> String {
    var value = text
    for _ in 0..<3 {
      guard let next = value.removingPercentEncoding, next != value else { break }
      value = next
    }
    return value
  }

  /// A file named by its checksum or an id of its own says nothing, however long that is.
  private static let fileId = try! NSRegularExpression(
    pattern: "(?<![0-9a-f])(?:[0-9a-f]{32,64}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?![0-9a-f])",
    options: .caseInsensitive)

  private static func withoutFileId(_ text: String) -> String {
    let value = text as NSString
    guard let match = fileId.firstMatch(in: text, range: NSRange(location: 0, length: value.length)) else {
      return text
    }
    return value.replacingCharacters(in: match.range, with: "")
  }

  private static let encoded = try! NSRegularExpression(pattern: "[A-Za-z0-9+/_-]{20,}")

  private static func holdsSecret(_ text: String) -> Bool {
    SecretShapes.found(in: text) || plain(text).contains(where: SecretShapes.found)
  }

  /// What the runs of a text that may be Base64 or hex stand for.
  private static func plain(_ text: String) -> [String] {
    let value = text as NSString
    return encoded.matches(in: text, range: NSRange(location: 0, length: value.length)).flatMap { match in
      let run = value.substring(with: match.range)
      return [hex(run), base64(run)].compactMap { $0 }.compactMap { String(data: $0, encoding: .isoLatin1) }
    }
  }

  private static func hex(_ run: String) -> Data? {
    let digits = run.utf8.map { Character(UnicodeScalar($0)).hexDigitValue }
    guard digits.count.isMultiple(of: 2), !digits.contains(nil) else { return nil }
    return Data(stride(from: 0, to: digits.count, by: 2).map { UInt8(digits[$0]! * 16 + digits[$0 + 1]!) })
  }

  private static func base64(_ run: String) -> Data? {
    var text = run.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    if text.utf8.count % 4 == 1 { text.removeLast() }
    text += String(repeating: "=", count: (4 - text.utf8.count % 4) % 4)
    return Data(base64Encoded: text)
  }
}
