import Foundation
import Testing

@testable import KettuKit

private func summary(_ id: String, parentId: String? = nil, task: String? = nil, title: String = "Title")
  throws -> SessionSummary
{
  let json: JSONValue = [
    "id": .string(id), "agentId": "codex", "projectPath": "/tmp/project", "scratch": false, "title": .string(title),
    "status": "ready", "attention": "none", "permissionCount": 0, "createdAt": 1, "updatedAt": 2,
    "parentId": parentId.map(JSONValue.string) ?? nil, "origin": task == nil ? "user" : "task", "description": nil,
    "missing": false, "branch": nil, "pr": nil, "model": nil, "pinnedAt": nil, "archivedAt": nil,
    "task": task.map { ["taskId": .string($0), "stepId": "build", "roundId": "r1"] } ?? nil,
  ]
  return try json.decode()
}

private func listed(_ sessions: [SessionSummary]) -> HostCache {
  var cache = HostCache()
  cache.load(sessions: sessions, projects: [], agents: [], agentOptions: [])
  return cache
}

private func reply(_ delta: SessionListDelta) -> HostListsReply {
  let away: any Error = CancellationError()
  return HostListsReply(
    sessions: .success(SessionListSync(delta: delta, sessions: delta.changed, runState: true)),
    projects: .failure(away), agents: .failure(away), agentOptions: .failure(away))
}

@Suite struct HostCacheChanges {
  @Test func namesTheSessionsEachChangeTouched() throws {
    var cache = listed([try summary("a"), try summary("b"), try summary("c")])
    let start = cache.summaryRevision
    #expect(cache.changedSessions(since: start) == [])

    cache.apply(.sessionSummary(try summary("a", title: "Renamed")))
    #expect(cache.changedSessions(since: start) == ["a"])
    cache.apply(.sessionRemoved(sessionId: "b"))
    cache.add(sessions: [try summary("d")])
    #expect(cache.changedSessions(since: start) == ["a", "b", "d"])

    // Events that change no summary leave the revision alone.
    let before = cache.summaryRevision
    cache.apply(.projectsChanged([]))
    #expect(cache.summaryRevision == before)
  }

  @Test func saysAnyMayHaveChangedAfterTheListIsReadAgain() throws {
    var cache = listed([try summary("a")])
    let start = cache.summaryRevision
    cache.apply(.sessionSummary(try summary("a", title: "Renamed")))
    cache.load(sessions: [try summary("a"), try summary("b")], projects: [], agents: [], agentOptions: [])
    #expect(cache.changedSessions(since: start) == nil)
    #expect(cache.changedSessions(since: cache.summaryRevision) == [])
  }

  @Test func saysAnyMayHaveChangedOnceItsRecordOfThemIsGone() throws {
    var cache = listed([try summary("a")])
    let start = cache.summaryRevision
    for index in 0..<40 { cache.apply(.sessionSummary(try summary("a", title: "Title \(index)"))) }
    #expect(cache.changedSessions(since: start) == nil)
    let recent = cache.summaryRevision - 1
    #expect(cache.changedSessions(since: recent) == ["a"])
  }

  @Test func namesWhatAnArchiveMovesAndTheStepsATaskTakesAlong() throws {
    var cache = listed([try summary("parent"), try summary("kid", parentId: "parent")])
    var start = cache.summaryRevision
    cache.archiveNow("parent", subSessions: false, at: 100)
    #expect(cache.changedSessions(since: start) == ["parent", "kid"])
    start = cache.summaryRevision
    cache.archiveSettled("parent", at: 100, archived: false)
    #expect(cache.changedSessions(since: start) == ["parent", "kid"])

    cache.add(sessions: [try summary("step", task: "t1")])
    start = cache.summaryRevision
    cache.apply(.taskRemoved(taskId: "t1"))
    #expect(cache.changedSessions(since: start) == ["step"])
    #expect(cache.summaries["step"] == nil)
  }

  @Test func keepsCountingWhenTheHostForgetsTheDevice() throws {
    var cache = listed([try summary("a")])
    let start = cache.summaryRevision
    cache.closed(.removed)
    #expect(cache.summaries.isEmpty)
    #expect(cache.summaryRevision > start)
    #expect(cache.changedSessions(since: start) == nil)
  }

  @Test func updatesPinnedProjectOrderOptimisticallyWhilePreservingOtherNoProjectFields() {
    var cache = HostCache()
    cache.load(
      noProject: NoProject(
        pinnedAt: 100, sessionSort: .custom, sessionOrder: ["s1"], pinnedSessionSort: .pin,
        pinnedProjectOrder: ["/a", "/b"]))
    #expect(cache.setPinnedProjectOrder(["/b", "/a"]) == true)
    #expect(cache.noProject?.pinnedProjectOrder == ["/b", "/a"])
    #expect(cache.noProject?.pinnedAt == 100)
    #expect(cache.noProject?.sessionSort == .custom)
    #expect(cache.noProject?.sessionOrder == ["s1"])
    #expect(cache.setPinnedProjectOrder(["/b", "/a"]) == false)
  }

  /// The lists are taken together once the slowest of them is in, so newer events come first.
  @Test func keepsWhatCameWhileTheSessionsWereRead() throws {
    for full in [true, false] {
      var cache = listed([try summary("a"), try summary("b"), try summary("c")])
      cache.apply(delta: SessionListDelta(revision: 10, full: false, changed: [], removed: []))

      cache.sessionsAsked()
      cache.apply(.sessionSummary(try summary("a", title: "Before the answer"), rev: 11))
      cache.apply(.sessionSummary(try summary("b", title: "After the answer"), rev: 13))
      cache.apply(.sessionRemoved(sessionId: "c", rev: 14))
      cache.apply(.sessionSummary(try summary("new", title: "Started"), rev: 15))
      let answered = [
        try summary("a", title: "As answered"), try summary("b", title: "As answered"), try summary("c"),
      ]
      cache.load(reply(SessionListDelta(revision: 12, full: full, changed: answered, removed: [])))

      #expect(cache.summaries["a"]?.title == "As answered")
      #expect(cache.summaries["b"]?.title == "After the answer")
      #expect(cache.summaries["c"] == nil)
      #expect(cache.summaries["new"]?.title == "Started")
      #expect(cache.sessionsRevision == 15)
    }
  }

  /// A connection that ends before the list is in leaves what changed while it was gone to the next.
  @Test func asksAgainForWhatNoListBrought() throws {
    var cache = listed([try summary("a"), try summary("b")])
    cache.apply(delta: SessionListDelta(revision: 10, full: false, changed: [], removed: []))
    cache.apply(.sessionSummary(try summary("a"), rev: 11))
    #expect(cache.sessionsRevision == 11)

    // `b` changed at 12 while the phone was away.
    cache.sessionsAsked()
    cache.apply(.sessionSummary(try summary("a", title: "Live"), rev: 13))
    #expect(cache.summaries["a"]?.title == "Live")
    #expect(cache.sessionsRevision == 11)

    cache.sessionsAsked()
    #expect(cache.sessionsRevision == 11)
    let missed = [try summary("a", title: "Live"), try summary("b", title: "While away")]
    cache.load(reply(SessionListDelta(revision: 13, full: false, changed: missed, removed: [])))
    #expect(cache.summaries["b"]?.title == "While away")
    cache.apply(.sessionSummary(try summary("a"), rev: 14))
    #expect(cache.sessionsRevision == 14)
  }
}
