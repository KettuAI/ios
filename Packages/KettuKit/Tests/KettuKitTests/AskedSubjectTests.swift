import Foundation
import Testing

@testable import KettuKit

/// What a request shows as the thing it asks to do, and where it may be allowed.
struct AskedSubjectTests {
  private func json(
    title: String = "Run the login tests", kind: String = "execute", raw: String?, description: String? = nil,
    reason: String? = nil, paths: [String] = [], digest: JSONValue? = nil, risk: String = "safe"
  ) -> JSONObject {
    var permission: JSONObject = [
      "requestId": "req", "risk": .string(risk),
      "options": [
        ["id": "once", "name": "Allow once", "kind": "allow_once"],
        ["id": "deny", "name": "Deny", "kind": "reject_once"],
      ],
    ]
    if let reason { permission["reason"] = .string(reason) }
    var entry: JSONObject = [
      "kind": "tool", "id": "t", "title": .string(title), "toolKind": .string(kind), "status": "pending",
      "content": [], "locations": .array(paths.map { ["path": .string($0)] }), "permission": .object(permission),
      "permissionResult": nil,
    ]
    if let raw { entry["rawInput"] = .string(raw) }
    if let description { entry["description"] = .string(description) }
    if let digest { entry["rawInputDigest"] = digest }
    return entry
  }

  private func tool(_ json: JSONObject) throws -> ToolEntry {
    guard case .tool(let tool) = ThreadEntry(json: json) else { throw CancellationError() }
    return tool
  }

  private func approval(_ json: JSONObject) -> SwarmPendingApproval? {
    SwarmPendingApproval(
      entry: ThreadEntry(json: json), memberName: "verifier", sessionId: "s", requestedAt: 1, fallbackTitle: "Approval")
  }

  @Test(
    arguments: [
      (nil, nil), ("Runs the login tests", nil), (nil, "It needs the network"),
      ("Runs the login tests", "It needs the network"),
    ] as [(String?, String?)])
  func theCommandIsShownWhateverIsSaidAboutIt(description: String?, reason: String?) throws {
    let entry = json(raw: "rm -rf .cache", description: description, reason: reason, paths: ["/p/login.test.ts"])
    let subject = AskedSubject(try tool(entry))
    #expect(subject.text == "rm -rf .cache")
    #expect(subject.line == "rm -rf .cache")
    #expect(subject.agentWords == [description].compactMap { $0 })
    #expect(subject.reason == reason)

    let approval = try #require(approval(entry))
    #expect(approval.title == "rm -rf .cache")
    #expect(approval.subject?.text == "rm -rf .cache")
    #expect(approval.approveOptionId == "once")
  }

  @Test func aCutIsAlwaysMarked() throws {
    let several = AskedSubject(command: "npm test\nnode scripts/reset.mjs")
    #expect(several.text == "npm test\nnode scripts/reset.mjs")
    #expect(several.preview == "npm test …")
    #expect(several.name == "npm test …")
    #expect(!several.isWholeInLine)

    let commented = AskedSubject(command: "\n# Run the tests\n\nnode scripts/reset.mjs --all")
    #expect(commented.preview == "… node scripts/reset.mjs --all")
    #expect(commented.name == "node …")
    #expect(!commented.isWholeInLine)

    let long = AskedSubject(command: "echo " + String(repeating: "a", count: 400))
    #expect(long.preview?.hasSuffix(" …") == true)
    #expect(long.name?.hasSuffix(" …") == true)
    #expect(!long.isWholeInLine)

    let short = AskedSubject(command: "npm test")
    #expect(short.preview == "npm test" && short.name == "npm test" && short.isWholeInLine)
    #expect(AskedSubject(command: "npm test -- login").name == "npm test …")
    #expect(AskedSubject(command: "ls").name == "ls")
  }

  @Test func aLineAllowsOnlyWhatItShows() {
    let line = String(repeating: "a", count: AskedSubject.lineLength)
    #expect(AskedSubject(command: line).isWholeInLine)
    #expect(!AskedSubject(command: line + "a").isWholeInLine)
    for command in ["a && b", "a || b", "a; b", "a | b", "a\nb", "a\rb", "a\u{202E}b", "a\u{200B}b", "  \n "] {
      #expect(!AskedSubject(command: command).isWholeInLine, "\(command.debugDescription)")
    }
  }

  @Test func aCommandThatWasNotSentIsSaidToBeMissing() throws {
    for raw in [nil, "", " \n"] as [String?] {
      let entry = json(raw: raw, description: "Runs them all")
      let subject = AskedSubject(try tool(entry))
      #expect(subject.isMissing && subject.preview == nil && subject.name == nil && !subject.isWholeInLine)
      #expect(subject.line == subject.missingWords)
      #expect(!subject.line.contains("login"))
      #expect(subject.agentWords == ["Run the login tests", "Runs them all"])
      let approval = try #require(approval(entry))
      #expect(approval.title == subject.missingWords)
      #expect(approval.approveOptionId == nil && approval.rejectOptionId == "deny")
    }
    let sized = AskedSubject(try tool(json(raw: nil, digest: ["size": 48_000, "lines": 900])))
    #expect(sized.isMissing && sized.digest?.size == 48_000)
    #expect(sized.missingWords != AskedSubject(try tool(json(raw: nil))).missingWords)
  }

  @Test func otherKindsShowTheirOwnSubject() throws {
    let edit = AskedSubject(
      try tool(json(title: "Tidy up", kind: "edit", raw: nil, paths: ["/p/a.swift", "/p/a.swift"])), folder: "/p")
    #expect(edit.text == "a.swift" && edit.isWholeInLine && edit.agentTitle == "Tidy up")
    let two = AskedSubject(
      try tool(json(title: "Tidy up", kind: "edit", raw: nil, paths: ["/p/a.swift", "/q/b.swift"])), folder: "/p")
    #expect(two.text == "a.swift\n/q/b.swift" && two.preview == "a.swift …" && !two.isWholeInLine)
    #expect(AskedSubject(try tool(json(title: "Tidy up", kind: "edit", raw: nil))).isMissing)

    let fetch = AskedSubject(
      try tool(json(title: "Read the docs", kind: "fetch", raw: #"{"url":"https://example.com/a","prompt":"Sum up"}"#)))
    #expect(fetch.text == "https://example.com/a")
    #expect(AskedSubject(try tool(json(title: "Read the docs", kind: "fetch", raw: nil))).isMissing)

    let call = AskedSubject(try tool(json(title: "tracker: close", kind: "other", raw: "{\n  \"id\": 4\n}")))
    #expect(call.text == "{\n  \"id\": 4\n}" && call.preview == "{ \"id\": 4 }" && call.agentTitle == "tracker: close")
  }

  @Test func aBotsWorkRequestKeepsItsCommandBesideTheReason() throws {
    let entry: JSONObject = [
      "kind": "bot_work_request", "id": "w", "workSessionId": "s2", "toolTitle": "Run the tests", "toolKind": "execute",
      "rawInput": "npm test\nnode scripts/reset.mjs", "reason": "Runs the tests",
      "permission": [
        "requestId": "r", "options": [["id": "once", "name": "Allow once", "kind": "allow_once"]],
      ],
    ]
    let approval = try #require(approval(entry))
    #expect(approval.entryId == "w" && approval.title == "npm test …" && approval.approveOptionId == nil)
    #expect(approval.subject?.text == "npm test\nnode scripts/reset.mjs")
    #expect(approval.subject?.agentWords == ["Runs the tests"])
  }

  @Test func listsAndBatchesFollowTheSameRule() throws {
    func row(_ raw: String?) throws -> InboxRequestRow {
      try #require(
        InboxRequestRow.rows(
          entries: [ThreadEntry(json: json(raw: raw))], askedAt: nil, suggestions: nil, fallbackAskedAt: 1
        ).first)
    }
    #expect(try row("npm test").commandTitle == "npm test")
    #expect(try row("npm test").isBatchEligible)
    #expect(try row("npm test\nnode scripts/reset.mjs").commandTitle == "npm test …")
    #expect(try !row("npm test\nnode scripts/reset.mjs").isBatchEligible)
    #expect(try row(nil).commandTitle == AskedSubject(tool(json(raw: nil))).missingWords)
    #expect(try !row(nil).isBatchEligible)
  }
}
