import Foundation

/// The Markdown a conversation is exported as: a title, facts about it as a list, then its blocks,
/// a session's or its side chat's alike.
public struct ConversationExport: Sendable {
  private var lines: [String]

  public init(title: String, facts: [String]) {
    lines = ["# \(title)", ""] + facts.map { "- \($0)" } + ["", "---"]
  }

  public mutating func add(_ block: String) {
    lines += ["", block]
  }

  /// A message under its speaker's heading.
  public mutating func add(heading: String, body: String) {
    add("## \(heading)")
    if !body.isEmpty { add(body) }
  }

  public var markdown: String { lines.joined(separator: "\n") }

  /// The session's side chat alone, none of its conversation, headed with the session it belongs to.
  public static func sideChat(
    of session: SessionView, parent: String, facts: [String], agentName: (String) -> String
  ) -> String {
    var export = ConversationExport(title: t("Side chat — \(parent)"), facts: [t("Side chat from: \(parent)")] + facts)
    for entry in session.sideChat?.entries ?? [] {
      export.add(heading: "You", body: asked(entry.question, about: entry.quote))
      for steer in entry.steers ?? [] {
        export.add(heading: "You", body: asked(steer.question, about: steer.quote))
      }
      var replies = entry.steps.map { "> Tool: `\($0.title.replacingOccurrences(of: "\n", with: " "))`" }
      let answer = entry.answer.trimmingCharacters(in: .whitespacesAndNewlines)
      if !answer.isEmpty { replies.append(answer) }
      switch entry.status {
      case .failed: replies.append(entry.error.map { "\(t("Failed")): \($0)" } ?? t("The answer failed."))
      case .stopped: replies.append("(\(t("Stopped")))")
      case .answering, .answered, .other: break
      }
      guard !replies.isEmpty else { continue }
      export.add("## \(agentName(entry.agentId))")
      for reply in replies { export.add(reply) }
    }
    return export.markdown
  }

  private static func asked(_ question: String, about quote: String?) -> String {
    let quoted = quote?.split(separator: "\n", omittingEmptySubsequences: false)
      .map { $0.isEmpty ? ">" : "> \($0)" }.joined(separator: "\n")
    return [quoted ?? "", question.trimmingCharacters(in: .whitespacesAndNewlines)]
      .filter { !$0.isEmpty }.joined(separator: "\n\n")
  }
}
