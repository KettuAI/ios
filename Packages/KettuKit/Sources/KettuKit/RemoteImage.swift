import Foundation

// The pictures of a reply that lie on the web. The computer gets them and keeps them with the
// session; this device asks the computer, never the site, and only for one the user may see by
// itself (`AddressRisk`).

/// Why a picture did not come.
public enum RemoteImageFailure: String, Hashable, Sendable {
  /// The site answered with an error.
  case status
  case timeout
  case tooLarge = "too_large"
  /// What came is no picture Kettu shows.
  case unsupported
  case unreachable
  /// The address, or one it leads to, is not on the public web.
  case refused
  /// It came, but could not be written to the computer's disk.
  case storage
}

/// What the computer says of a picture.
public enum RemoteImageAnswer: Hashable, Sendable {
  /// It is kept with the session: `hash` names it for `HostClient.blob`, and the size is nil for a
  /// format whose header does not tell.
  case saved(hash: String, mimeType: String, width: Int?, height: Int?)
  /// No kept copy and nothing more was asked for, or the user stopped it.
  case unloaded
  case failed(RemoteImageFailure, status: Int?)
}

extension RemoteImageAnswer: Decodable {
  private enum Keys: String, CodingKey { case state, hash, mimeType, width, height, reason, status }

  public init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: Keys.self)
    switch try values.decode(String.self, forKey: .state) {
    case "saved":
      self = .saved(
        hash: try values.decode(String.self, forKey: .hash),
        mimeType: try values.decode(String.self, forKey: .mimeType),
        width: try values.decodeIfPresent(Int.self, forKey: .width),
        height: try values.decodeIfPresent(Int.self, forKey: .height))
    case "failed":
      let reason = try values.decode(String.self, forKey: .reason)
      self = .failed(
        RemoteImageFailure(rawValue: reason) ?? .unreachable,
        status: try values.decodeIfPresent(Int.self, forKey: .status))
    default: self = .unloaded
    }
  }
}

extension HostClient {
  /// A reply's picture from the web. Without `asking` the computer only looks for the copy it kept,
  /// and asks no site. Hosts before 0.2.4 throw `unknown_method`.
  public func remoteImage(_ sessionId: String, url: String, asking: Bool) async throws -> RemoteImageAnswer {
    try await call(
      "links.image",
      [
        "sessionId": .string(sessionId), "url": .string(url),
        "ask": ["how": .string(asking ? "click" : "saved")],
      ])
  }

  public func cancelRemoteImage(_ sessionId: String, url: String) async throws {
    try await send("links.cancelImage", ["sessionId": .string(sessionId), "url": .string(url)])
  }
}

/// A picture on the web that a reply shows.
public struct WebPicture: Hashable, Sendable {
  /// As it goes to the computer.
  public let address: String
  /// What the reply calls it; empty when it does not say.
  public let alt: String

  public init(address: String, alt: String) {
    self.address = address
    self.alt = alt
  }

  /// The most pictures of one reply that load by themselves. Many of them can spell a text with what
  /// is asked for, one character each, which no single address shows.
  public static let perReply = 20

  /// Whether the computer may ask for an address: http or https at its own port, by the name of a
  /// host on the public web, without a user. SVG is left out by its name, since it is refused.
  public static func canShow(_ url: URL) -> Bool {
    guard url.absoluteString.utf16.count <= 2048, let scheme = url.scheme?.lowercased(),
      scheme == "https" || scheme == "http", url.port == nil || url.port == (scheme == "https" ? 443 : 80),
      url.user(percentEncoded: true) == nil, url.password(percentEncoded: true) == nil,
      let host = url.host(percentEncoded: true), isPublicName(host)
    else { return false }
    let path = url.path(percentEncoded: true).lowercased()
    return !path.hasSuffix(".svg") && !path.hasSuffix(".svgz")
  }

  /// Names that never lead to the public web: those of a home or an office network, and those with a
  /// use of their own.
  private static let privateSuffixes: Set<String> = [
    "localhost", "local", "internal", "localdomain", "lan", "home", "corp", "intranet", "private", "localnet", "test",
    "arpa", "onion", "invalid", "alt",
  ]

  private static func isPublicName(_ host: String) -> Bool {
    var name = host.lowercased()
    if name.hasSuffix(".") { name.removeLast() }
    let labels = name.split(separator: ".", omittingEmptySubsequences: false)
    guard labels.count >= 2, name.utf8.count <= 253, let last = labels.last,
      !privateSuffixes.contains(String(last)),
      // An IPv4 address ends in a number, also written in hex, and an IPv6 one has colons.
      last.contains(where: { !("0"..."9").contains($0) }), !last.hasPrefix("0x")
    else { return false }
    return labels.allSatisfy { label in
      (1...63).contains(label.utf8.count)
        && label.allSatisfy { ("a"..."z").contains($0) || ("0"..."9").contains($0) || $0 == "-" || $0 == "_" }
    }
  }

  private static func isBadge(_ url: URL) -> Bool {
    let host = url.host(percentEncoded: true)?.lowercased() ?? ""
    let hosts = ["img.shields.io", "badgen.net", "flat.badgen.net", "badge.fury.io"]
    return hosts.contains(host) || host.hasPrefix("badges.")
      || url.path(percentEncoded: true).range(
        of: "/badges?(?:[/.]|$)", options: [.regularExpression, .caseInsensitive]) != nil
  }

  /// A part of a passage: words, or the pictures that have a line to themselves.
  public enum Part: Hashable, Sendable {
    case text(AttributedString)
    case pictures([WebPicture])

    public var pictures: [WebPicture] {
      if case .pictures(let pictures) = self { pictures } else { [] }
    }
  }

  /// A passage cut where its pictures go. Only a picture on a line without words is drawn as one:
  /// among words it stays the link it is, so a badge does not push a sentence apart. Nil when it has
  /// none to draw.
  public static func parts(of text: AttributedString) -> [Part]? {
    guard text.runs.contains(where: { $0.imageURL != nil }) else { return nil }
    var parts: [Part] = []
    // Since the last part: where its words began, and where the line being read began.
    var from = text.startIndex
    var line = text.startIndex
    var pictures: [WebPicture] = []
    var words = false
    func end(at index: AttributedString.Index, next: AttributedString.Index) {
      defer {
        line = next
        pictures = []
        words = false
      }
      guard !words, !pictures.isEmpty else { return }
      if from < line {
        // Without the break before the pictures' line.
        let passage = AttributedString(text[from..<text.characters.index(before: line)])
        if passage.characters.contains(where: { !$0.isWhitespace }) { parts.append(.text(passage)) }
      }
      if case .pictures(let above) = parts.last {
        parts[parts.count - 1] = .pictures(above + pictures)
      } else {
        parts.append(.pictures(pictures))
      }
      from = next
    }
    for run in text.runs {
      if run.link == nil, let url = run.imageURL, canShow(url), !isBadge(url) {
        let alt = String(text[run.range].characters).replacingOccurrences(of: "\u{FFFC}", with: "")
          .trimmingCharacters(in: .whitespacesAndNewlines)
        pictures.append(WebPicture(address: url.absoluteString, alt: alt))
        continue
      }
      for index in text[run.range].characters.indices {
        let character = text.characters[index]
        if character.isNewline {
          end(at: index, next: text.characters.index(after: index))
        } else if !character.isWhitespace {
          words = true
        }
      }
    }
    end(at: text.endIndex, next: text.endIndex)
    guard !parts.isEmpty else { return nil }
    if from < text.endIndex {
      let rest = AttributedString(text[from...])
      if rest.characters.contains(where: { !$0.isWhitespace }) { parts.append(.text(rest)) }
    }
    return parts
  }

  /// The pictures of a reply that load by themselves as far as their number goes: the first
  /// `perReply` of those whose address is no risk, each address once.
  public static func first(_ addresses: [String]) -> Set<String> {
    var kept: Set<String> = []
    for address in addresses where kept.count < perReply && !kept.contains(address) {
      if AddressRisk(address) == nil { kept.insert(address) }
    }
    return kept
  }
}
