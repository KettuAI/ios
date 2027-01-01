import Foundation
import Testing

@testable import KettuKit

@Suite struct NotificationTidyStateTests {
  private static func makeSummary(
    id: String,
    title: String = "Task",
    updatedAt: Double = 1_000,
    status: SessionStatus = .ready,
    attention: SessionAttention = .none,
    permissionCount: Int = 0,
    parentId: String? = nil,
    origin: SessionOrigin = .user,
    archivedAt: Double? = nil
  ) -> SessionSummary {
    let json: JSONObject = [
      "id": .string(id),
      "agentId": "claude-code",
      "projectPath": "/repo",
      "scratch": false,
      "status": .string(status.rawValue),
      "title": .string(title),
      "updatedAt": .double(updatedAt),
      "createdAt": 1,
      "attention": .string(attention.rawValue),
      "permissionCount": .int(permissionCount),
      "parentId": parentId.map(JSONValue.string) ?? .null,
      "origin": .string(origin.rawValue),
      "missing": false,
      "archivedAt": archivedAt.map(JSONValue.double) ?? .null,
    ]
    return try! JSONValue.object(json).decode()
  }

  private static func makeState(_ summaries: [String: SessionSummary]) -> NotificationTidyState {
    NotificationTidyState(
      summaries: summaries,
      isArchived: { HomeTreeBuilder.isArchived($0, summaries: summaries) })
  }

  @Test func ignoresTitleUpdatedAtAndStreamingProgressChanges() {
    let s1 = Self.makeSummary(id: "s1", title: "Old", updatedAt: 10, status: .running, attention: .none)
    let summaries1 = ["s1": s1]
    var state = Self.makeState(summaries1)

    let s1Streaming = Self.makeSummary(
      id: "s1", title: "New title", updatedAt: 99_999, status: .running, attention: .none)
    let changed = state.update(
      summaries: ["s1": s1Streaming],
      touched: ["s1"],
      whole: false,
      isArchived: { HomeTreeBuilder.isArchived($0, summaries: ["s1": s1Streaming]) })
    #expect(!changed)
  }

  @Test func ignoresTitleAndTimestampChangesOnUnreadSession() {
    let s1 = Self.makeSummary(id: "s1", title: "Old", updatedAt: 10, attention: .unread)
    var state = Self.makeState(["s1": s1])

    let s1Updated = Self.makeSummary(id: "s1", title: "Renamed", updatedAt: 20, attention: .unread)
    let changed = state.update(
      summaries: ["s1": s1Updated],
      touched: ["s1"],
      whole: false,
      isArchived: { HomeTreeBuilder.isArchived($0, summaries: ["s1": s1Updated]) })
    #expect(!changed)
  }

  @Test func detectsErrorClearNetZeroSwapAndBotChanges() {
    let err = Self.makeSummary(id: "e1", attention: .error)
    let unreadA = Self.makeSummary(id: "u1", attention: .unread)
    let bot = Self.makeSummary(id: "b1", attention: .unread, origin: .botMain)
    var state = Self.makeState(["e1": err, "u1": unreadA, "b1": bot])

    // Clearing error alone changes the state.
    let errCleared = Self.makeSummary(id: "e1", attention: .none)
    var afterErr = ["e1": errCleared, "u1": unreadA, "b1": bot]
    let errChanged = state.update(
      summaries: afterErr, touched: ["e1"], whole: false,
      isArchived: { HomeTreeBuilder.isArchived($0, summaries: afterErr) })
    #expect(errChanged)
    #expect(!state.applies(sessionId: "e1", kind: .error))

    // Reading u1 while u2 becomes unread keeps unread count equal (1 -> 1) but still changes state.
    let unreadARead = Self.makeSummary(id: "u1", attention: .none)
    let unreadB = Self.makeSummary(id: "u2", attention: .unread)
    afterErr["u1"] = unreadARead
    afterErr["u2"] = unreadB
    let swapChanged = state.update(
      summaries: afterErr, touched: ["u1", "u2"], whole: true,
      isArchived: { HomeTreeBuilder.isArchived($0, summaries: afterErr) })
    #expect(swapChanged)
    #expect(!state.applies(sessionId: "u1", kind: .turnEnded))
    #expect(state.applies(sessionId: "u2", kind: .turnEnded))

    // Reading a Bot session changes state.
    var afterBot = afterErr
    afterBot["b1"] = Self.makeSummary(id: "b1", attention: .none, origin: .botMain)
    let botChanged = state.update(
      summaries: afterBot, touched: ["b1"], whole: false,
      isArchived: { HomeTreeBuilder.isArchived($0, summaries: afterBot) })
    #expect(botChanged)
    #expect(!state.applies(sessionId: "b1", kind: .turnEnded))
  }

  @Test func keepsNonSessionKindsWhenEntryIsAbsent() {
    let state = NotificationTidyState()
    let kept: [PushNotice.Kind] = [.routineEnded, .routinePaused, .planLimit, .deviceRequest, .deviceJoined]
    for kind in kept {
      #expect(state.applies(sessionId: "missing", kind: kind))
    }
    #expect(!state.applies(sessionId: "missing", kind: .permission))
    #expect(!state.applies(sessionId: "missing", kind: .turnEnded))
    #expect(!state.applies(sessionId: "missing", kind: .error))
  }

  @Test func dropsChildWhenParentIsArchived() {
    let parent = Self.makeSummary(id: "p1", attention: .none)
    let child = Self.makeSummary(id: "c1", attention: .permission, permissionCount: 1, parentId: "p1")
    var state = Self.makeState(["p1": parent, "c1": child])
    #expect(state.applies(sessionId: "c1", kind: .permission))

    let archivedParent = Self.makeSummary(id: "p1", attention: .none, archivedAt: 1_234)
    let next = ["p1": archivedParent, "c1": child]
    let parentChanged = state.update(
      summaries: next, touched: ["p1"], whole: true,
      isArchived: { HomeTreeBuilder.isArchived($0, summaries: next) })
    #expect(parentChanged)
    #expect(state.entries["c1"] == nil)
    #expect(!state.applies(sessionId: "c1", kind: .permission))
  }
}
