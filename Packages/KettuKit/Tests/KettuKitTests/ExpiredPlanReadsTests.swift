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
