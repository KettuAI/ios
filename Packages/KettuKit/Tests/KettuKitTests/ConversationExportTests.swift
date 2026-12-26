import Foundation
import Testing

@testable import KettuKit

private func session(sideChat: [[String: JSONValue]]) throws -> SessionView {
  let entries = sideChat.map { changes in
    var entry: JSONObject = [
      "id": "e", "question": "Why a map?", "quote": nil, "agentId": "claude-code", "route": "claude",
      "status": "answered", "answer": "It keeps the order.", "steps": [], "saw": nil, "error": nil,
      "askedAt": 1, "answeredAt": 2,
    ]
    for (key, value) in changes { entry[key] = value }
    return JSONValue.object(entry)
  }
  return try JSONValue.object([
    "id": "s1", "agentId": "claude-code", "projectPath": "/p", "status": "idle", "title": "Fix the parser",
    "config": [], "commands": [], "createdAt": 1, "updatedAt": 2, "parentId": nil, "origin": "user",
    "queue": [], "queuePaused": false,
    "sideChat": ["route": "claude", "answerAgent": nil, "entries": .array(entries)],
  ]).decode()
}

private func export(_ view: SessionView) -> String {
  ConversationExport.sideChat(of: view, parent: "Fix the parser", facts: ["Agent: Claude Code"]) { _ in
    "Claude Code"
  }
}

@Suite struct ConversationExportTests {
  @Test func conversationShape() {
    var export = ConversationExport(title: "T", facts: ["Agent: A", "Exported: now"])
    export.add(heading: "You", body: "Hi")
    export.add("> Tool: `ls`")
    #expect(export.markdown == "# T\n\n- Agent: A\n- Exported: now\n\n---\n\n## You\n\nHi\n\n> Tool: `ls`")
  }

  @Test func sideChatSaysWhichSessionItBelongsTo() throws {
    let markdown = export(try session(sideChat: [[:]]))
    #expect(
      markdown == """
        # Side chat — Fix the parser

        - Side chat from: Fix the parser
        - Agent: Claude Code

        ---

        ## You

        Why a map?

        ## Claude Code

        It keeps the order.
        """)
  }

  @Test func sideChatKeepsQuotesStepsSteersAndHowEachAnswerEnded() throws {
    let markdown = export(
      try session(sideChat: [
        [
          "quote": "one\n\ntwo", "steps": [["kind": "read", "title": "Read a.swift"]],
          "steers": [["id": "t", "question": "Only the names", "quote": nil, "at": 2]], "status": "stopped",
        ],
        ["question": "Again", "answer": "", "status": "failed", "error": "Overloaded"],
        ["question": "Still there?", "answer": "", "status": "answering"],
      ]))
    #expect(
      markdown.hasSuffix(
        """
        ## You

        > one
        >
        > two

        Why a map?

        ## You

        Only the names

        ## Claude Code

        > Tool: `Read a.swift`

        It keeps the order.

        (Stopped)

        ## You

        Again

        ## Claude Code

        Failed: Overloaded

        ## You

        Still there?
        """))
  }

  @Test func emptySideChatIsOnlyItsHead() throws {
    let markdown = export(try session(sideChat: []))
    #expect(markdown.hasSuffix("- Agent: Claude Code\n\n---"))
  }
}
