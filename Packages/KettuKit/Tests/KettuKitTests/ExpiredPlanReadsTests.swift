import Testing

@testable import KettuKit

private func limit(_ window: String, used: Double? = 40, resetsAt: Double?, observedAt: Double) -> PlanLimit {
  PlanLimit(
    window: window, label: window, usedPercent: used, resetsAt: resetsAt, state: .ok, observedAt: observedAt)
}

private func card(_ limits: [PlanLimit], reachable: Bool = true, now: Double = 1000) -> ExpiredPlanReads.Card? {
  ExpiredPlanReads.Card(key: "account:a", limits: limits, reachable: reachable, now: now)
}

@Test func onlyAWindowReadBeforeItsResetHasExpired() {
  #expect(card([limit("5h", resetsAt: 1000, observedAt: 500)]) != nil)
  #expect(card([limit("5h", resetsAt: 1001, observedAt: 500)]) == nil)
  #expect(card([limit("5h", resetsAt: 900, observedAt: 900)]) == nil)
  #expect(card([limit("5h", resetsAt: nil, observedAt: 500)]) == nil)
  #expect(card([limit("5h", used: nil, resetsAt: 900, observedAt: 500)]) == nil)
}

@Test func anExpiredResetIsAskedOnceUntilItChanges() throws {
  var reads = ExpiredPlanReads()
  let first = try #require(card([limit("5h", resetsAt: 900, observedAt: 500)]))
  #expect(reads.due([first]) == ["account:a"])
  // The computer answered with the same old reading.
  #expect(reads.due([first]).isEmpty)

  let next = try #require(card([limit("5h", resetsAt: 1900, observedAt: 950)], now: 2000))
  #expect(reads.due([next]) == ["account:a"])

  // Read again: nothing has expired, so the same reset counts anew.
  #expect(reads.due([]).isEmpty)
  #expect(reads.due([next]) == ["account:a"])
}

@Test func aCardOutOfReachIsAskedOnceItCanBe() throws {
  var reads = ExpiredPlanReads()
  let window = limit("5h", resetsAt: 900, observedAt: 500)
  let away = try #require(card([window], reachable: false))
  let back = try #require(card([window]))
  #expect(reads.due([away]).isEmpty)
  #expect(reads.due([back]) == ["account:a"])
  // A drop and a reconnect do not ask again.
  #expect(reads.due([away]).isEmpty)
  #expect(reads.due([back]).isEmpty)
}

@Test func quietReadFinishingFirstDoesNotClearForcedReadingState() {
  var tracker = PlanLimitReadTracker()
  let quietKeys = tracker.start(["account:a"], force: false, quiet: true)
  #expect(quietKeys == ["account:a"])
  #expect(tracker.states["account:a"] == nil)

  // A user-triggered forced refresh overlaps the quiet read.
  let forcedKeys = tracker.start(["account:a"], force: true, quiet: false)
  #expect(forcedKeys == ["account:a"])
  #expect(tracker.states["account:a"] == .reading)

  // The quiet read returns early from cooldown; the forced refresh must keep showing .reading.
  tracker.finish("account:a", ok: true, quiet: true, cancelled: false)
  #expect(tracker.states["account:a"] == .reading)
  #expect(tracker.isAsking("account:a"))

  // Once the forced refresh finishes, .reading clears.
  tracker.finish("account:a", ok: true, quiet: false, cancelled: false)
  #expect(tracker.states["account:a"] == nil)
  #expect(!tracker.isAsking("account:a"))
}

@Test func overlappingVisibleReadsWaitForLastVisibleReadToFinish() {
  var tracker = PlanLimitReadTracker()
  let first = tracker.start(["account:a"], force: true, quiet: false)
  let second = tracker.start(["account:a"], force: true, quiet: false)
  #expect(first == ["account:a"])
  #expect(second == ["account:a"])
  tracker.finish("account:a", ok: true, quiet: false, cancelled: false)
  #expect(tracker.states["account:a"] == .reading)
  tracker.finish("account:a", ok: false, quiet: false, cancelled: false)
  #expect(tracker.states["account:a"] == .failed)
  // A subsequent quiet read that succeeds clears the failure state.
  let quietRetry = tracker.start(["account:a"], force: false, quiet: true)
  #expect(quietRetry == ["account:a"])
  tracker.finish("account:a", ok: true, quiet: true, cancelled: false)
  #expect(tracker.states["account:a"] == nil)
}
