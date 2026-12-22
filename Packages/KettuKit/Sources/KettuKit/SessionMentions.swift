import Foundation

/// A session a message points the agent at.
public struct SessionMention: Hashable, Sendable, Identifiable {
  public var sessionId: String
  public var title: String
  /// The session's project on its computer; nil for one without.
  public var projectPath: String?
  /// The paired computer it is on; nil for the one the message goes to.
  public var hostId: String?
  public var status: String?

  public var id: String { sessionId }

  public init(
    sessionId: String, title: String, projectPath: String? = nil, hostId: String? = nil, status: String? = nil
  ) {
    self.sessionId = sessionId
    self.title = title
    self.projectPath = projectPath
    self.hostId = hostId
    self.status = status
  }
}

/// Sessions named in a message. A draft holds `@session:<id>` for each; the message that goes says
/// its title in quotes, with a block of exact ids under the text, which is the form every Kettu
/// client writes and reads.
public enum SessionMentions {
  /// How many different sessions one message names.
  public static let limit = 12

  private static let header =
    "Referenced sessions (the user picked these; read them with get_session / read_session_history and message them with send_message, using the exact id):"
  private static let headers: Set<String> = [
    header,
    "Referenced sessions (the user picked these; read them with `get_session` / `read_session_history` and message them with `send_message`, using the exact id):",
    "Referenced project session (use `get_session`, `read_session_history`, or `send_message` with exact `id`):",
    "Referenced project sessions (use `get_session`, `read_session_history`, or `send_message` with exact `id`):",
  ]

  public static func token(_ sessionId: String) -> String { "@session:\(sessionId)" }

  /// The words of a draft that name sessions, in order, each once.
  public static func tokens(in text: String) -> [String] {
    guard text.contains("@session:") else { return [] }
    var seen = Set<String>()
    return text.matches(of: /@session:[A-Za-z0-9_-]+/).map { String($0.output) }.filter { seen.insert($0).inserted }
  }

  /// A draft as it goes: titles for its words, and the block under it. A session `find` no longer
  /// knows leaves nothing behind.
  public static func write(_ text: String, find: (String) -> SessionMention?) -> String {
    guard text.contains("@session:") else { return text }
    var named: [SessionMention] = []
    let body = text.replacing(/@session:([A-Za-z0-9_-]+)/) { match in
      guard let mention = find(String(match.output.1)) else { return "" }
      if !named.contains(where: { $0.sessionId == mention.sessionId }) {
        guard named.count < limit else { return "\"\(line(mention.title))\"" }
        named.append(mention)
      }
      return "\"\(line(mention.title))\""
    }
    let trimmed = body.replacing(/[ \t]{2,}/, with: " ").trimmingCharacters(in: .whitespacesAndNewlines)
    guard !named.isEmpty else { return trimmed }
    let block = ([header] + named.map(item)).joined(separator: "\n")
    return trimmed.isEmpty ? block : trimmed + "\n\n" + block
  }

  /// A sent message's own words and the sessions its block names; nil for one without the block.
  public static func read(_ text: String) -> (text: String, sessions: [SessionMention])? {
    guard text.contains("](kettu://session/") else { return nil }
    let lines = text.replacing("\r\n", with: "\n").split(separator: "\n", omittingEmptySubsequences: false)
      .map(String.init)
    let end = (lines.lastIndex { !$0.trimmingCharacters(in: .whitespaces).isEmpty } ?? -1) + 1
    guard let at = lines[..<end].lastIndex(where: headers.contains), at + 1 < end,
      at == 0 || lines[at - 1].isEmpty
    else { return nil }
    var sessions: [SessionMention] = []
    for line in lines[(at + 1)..<end] {
      guard let mention = parse(line) else { return nil }
      if !sessions.contains(where: { $0.sessionId == mention.sessionId }) { sessions.append(mention) }
    }
    let body = lines[..<at].joined(separator: "\n")
    return (body.trimmingCharacters(in: .whitespacesAndNewlines), sessions)
  }

  /// A sent message as a draft again, its titles back to words the composer draws as chips.
  public static func draft(from text: String) -> String {
    guard let read = read(text) else { return text }
    return read.sessions.reduce(read.text) { body, mention in
      body.replacingOccurrences(of: "\"\(line(mention.title))\"", with: token(mention.sessionId))
    }
  }

  private static func item(_ mention: SessionMention) -> String {
    let title = line(mention.title).replacing(/[\[\]\\]/) { "\\\($0.output)" }
    let id = code(mention.sessionId)
    let link = id.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(.init(charactersIn: "-_.~"))) ?? id
    let project = mention.projectPath.map(code).flatMap { $0.isEmpty ? nil : $0 } ?? "none"
    let host = mention.hostId.map { ", `host`: `\(code($0))`" } ?? ""
    let status = mention.status.map { ", `status`: `\(code($0))`" } ?? ""
    return "- [\(title)](kettu://session/\(link)) (`sessionId`: `\(id)`, `project`: `\(project)`\(host)\(status))"
  }

  private static func parse(_ text: String) -> SessionMention? {
    let form =
      /- \[(.+)\]\(kettu:\/\/session\/([^)\s]+)\) \(`sessionId`: `([^`]+)`, `project`: `([^`]+)`(?:, `host`: `([^`]+)`)?(?:, `hostName`: `[^`]+`)?(?:, `status`: `([^`]+)`)?\)/
    guard let match = text.wholeMatch(of: form)?.output, match.2.removingPercentEncoding == String(match.3) else {
      return nil
    }
    return SessionMention(
      sessionId: String(match.3), title: match.1.replacing(/\\([\[\]\\])/) { String($0.output.1) }.description,
      projectPath: match.4 == "none" ? nil : String(match.4), hostId: match.5.map(String.init),
      status: match.6.map(String.init))
  }

  private static func line(_ text: String) -> String {
    let clean = text.replacing(/\s+/, with: " ").trimmingCharacters(in: .whitespaces)
    return clean.isEmpty ? "Untitled session" : clean
  }

  private static func code(_ text: String) -> String { line(text).replacing("`", with: "'") }
}
