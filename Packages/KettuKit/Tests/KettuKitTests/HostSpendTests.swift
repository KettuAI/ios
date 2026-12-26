import Foundation
import Testing

@testable import KettuKit

struct HostSpendTests {
  private func makeSummary(days: [DayUsage]) -> UsageSummary {
    UsageSummary(
      days: days,
      models: [ModelUsage(agentId: "claude-code~work", model: "claude-secret", parts: TokenParts())],
      projects: [
        ProjectUsage(agentId: "claude-code~work", project: "/Users/me/private", scratch: false, parts: TokenParts())
      ],
      sources: ["claude-code~work": .log],
      first: 0,
      agents: ["claude-code~work"],
      pricesAsOf: "2026-12-01")
  }

  private func parts(input: Int, cost: Double? = nil) -> TokenParts {
    var p = TokenParts()
    p.input = input
    p.cost = cost
    return p
  }

  private func utcCalendar() -> UsageCalendar {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = TimeZone(secondsFromGMT: 0)!
    return UsageCalendar(cal)
  }

  private func tempFolder() throws -> URL {
    let dir = FileManager.default.temporaryDirectory.appending(path: "host-spend-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
  }

  @Test func offlineComputerStaysInTotalsAndUpdatesKeepIt() throws {
    let dir = try tempFolder()
    defer { try? FileManager.default.removeItem(at: dir) }
    let file = AppGroupFile.spend(in: dir)
    let calendar = utcCalendar()
    let today = calendar.day(of: 1_766_620_800_000)  // 2025-12-25T00:00:00Z

    let hostA = HostSpend(
      summary: makeSummary(days: [DayUsage(day: 29, agentId: "claude-code", parts: parts(input: 2_100, cost: 1.5))]),
      day: today)
    let hostB = HostSpend(
      summary: makeSummary(days: [DayUsage(day: 29, agentId: "codex", parts: parts(input: 2_600, cost: 2.0))]),
      day: today)
    try file.write(HostSpendStore(hosts: ["a": hostA, "b": hostB]))

    // Reload as after an app restart with only host A refreshed.
    let (loaded, locked) = HostSpendStore.readForUpdate(file)
    #expect(!locked)
    var store = try #require(loaded)
    store.hosts["a"] = HostSpend(
      summary: makeSummary(days: [DayUsage(day: 29, agentId: "claude-code", parts: parts(input: 3_000, cost: 2.0))]),
      day: today)
    try file.write(store)

    let spend = try #require(
      store.spend(
        for: ["a", "b"], days: 30, today: today, calendar: calendar,
        agentName: { $0 }, otherLabel: "Other"))
    #expect(spend.month == 5_600)
    #expect(spend.today == 5_600)
    #expect(spend.monthCost == 4.0)
    #expect(spend.agents == ["claude-code", "codex"])
  }

  @Test func pruneDropsRemovedComputerAndClearsWhenLastRemoved() {
    let calendar = utcCalendar()
    let today = calendar.day(of: 1_766_620_800_000)
    var store = HostSpendStore(hosts: [
      "a": HostSpend(
        summary: makeSummary(days: [DayUsage(day: 29, agentId: "claude-code", parts: parts(input: 1_000))]),
        day: today),
      "b": HostSpend(
        summary: makeSummary(days: [DayUsage(day: 29, agentId: "codex", parts: parts(input: 2_000))]),
        day: today),
    ])

    let prunedB = store.prune(keeping: ["a"])
    #expect(prunedB)
    let prunedAgain = store.prune(keeping: ["a"])
    #expect(!prunedAgain)
    let afterOne = store.spend(
      for: ["a", "b"], days: 30, today: today, calendar: calendar,
      agentName: { $0 }, otherLabel: "Other")
    #expect(afterOne?.month == 1_000)

    let prunedAll = store.prune(keeping: [])
    #expect(prunedAll)
    let afterAll = store.spend(
      for: [], days: 30, today: today, calendar: calendar,
      agentName: { $0 }, otherLabel: "Other")
    #expect(afterAll == nil)
  }

  @Test func includedIdsScopesToVisibleAccountWithoutPruning() {
    let calendar = utcCalendar()
    let today = calendar.day(of: 1_766_620_800_000)
    let store = HostSpendStore(hosts: [
      "a": HostSpend(
        summary: makeSummary(days: [DayUsage(day: 29, agentId: "claude-code", parts: parts(input: 1_000))]),
        day: today),
      "other-account": HostSpend(
        summary: makeSummary(days: [DayUsage(day: 29, agentId: "codex", parts: parts(input: 5_000))]),
        day: today),
    ])

    let spend = store.spend(
      for: ["a"], days: 30, today: today, calendar: calendar,
      agentName: { $0 }, otherLabel: "Other")
    #expect(spend?.month == 1_000)
    #expect(store.hosts["other-account"] != nil)
  }

  @Test func privacyStripsAccountSuffixAndOmitsProjectsAndModels() throws {
    let today = utcCalendar().day(of: 1_766_620_800_000)
    let entry = HostSpend(
      summary: makeSummary(days: [
        DayUsage(day: 29, agentId: "claude-code~work", parts: parts(input: 400, cost: 0.5)),
        DayUsage(day: 29, agentId: "claude-code~personal", parts: parts(input: 600, cost: 0.75)),
      ]),
      day: today)
    #expect(entry.rows.count == 1)
    #expect(entry.rows[0].agent == "claude-code")
    #expect(entry.rows[0].tokens == 1_000)
    #expect(entry.rows[0].cost == 1.25)

    let encoded = try String(decoding: JSONEncoder().encode(entry), as: UTF8.self)
    #expect(!encoded.contains("~work"))
    #expect(!encoded.contains("private"))
    #expect(!encoded.contains("claude-secret"))
  }

  @Test func dayAlignmentShiftsAcrossMidnightAndDst() throws {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = try #require(TimeZone(identifier: "America/New_York"))
    let usageCal = UsageCalendar(cal)
    // 2026-03-08 is US spring forward (23-hour day).
    let dayBefore = usageCal.day(of: 1_772_859_600_000)  // 2026-03-07T00:00-05:00
    let dayAfter = usageCal.add(days: 2, to: dayBefore)  // 2026-03-09T00:00-04:00 (47h later)

    let store = HostSpendStore(hosts: [
      "offline": HostSpend(
        day: dayBefore,
        rows: [
          HostSpend.Row(day: 0, agent: "claude-code", tokens: 100),  // drops out of window
          HostSpend.Row(day: 29, agent: "claude-code", tokens: 900),  // shifts to day 27
        ])
    ])

    let spend = try #require(
      store.spend(
        for: ["offline"], days: 30, today: dayAfter, calendar: usageCal,
        agentName: { $0 }, otherLabel: "Other"))
    #expect(spend.month == 900)
    #expect(spend.today == 0)
    // Last 14 bars cover days 16..<30, so shifted day 27 is at offset 11.
    #expect(spend.days[11] == [900])
    #expect(spend.days[13] == [0])
  }

  @Test func readForUpdateDistinguishesMissingFromUnreadable() throws {
    let dir = try tempFolder()
    defer { try? FileManager.default.removeItem(at: dir) }
    let file = AppGroupFile.spend(in: dir)

    let missing = HostSpendStore.readForUpdate(file)
    #expect(missing.store == nil)
    #expect(!missing.locked)

    let original = HostSpendStore(hosts: [
      "a": HostSpend(day: 0, rows: [HostSpend.Row(day: 29, agent: "codex", tokens: 123)])
    ])
    try file.write(original)
    try FileManager.default.setAttributes([.posixPermissions: 0o000], ofItemAtPath: file.url.path)
    defer { try? FileManager.default.setAttributes([.posixPermissions: 0o644], ofItemAtPath: file.url.path) }

    let locked = HostSpendStore.readForUpdate(file)
    #expect(locked.store == nil)
    #expect(locked.locked)

    try FileManager.default.setAttributes([.posixPermissions: 0o644], ofItemAtPath: file.url.path)
    let unlocked = HostSpendStore.readForUpdate(file)
    #expect(!unlocked.locked)
    #expect(unlocked.store == original)
  }

  @Test func spendFromDayStartsMatchesTodayAndLastBar() throws {
    let calendar = utcCalendar()
    let today = calendar.day(of: 1_766_620_800_000)  // 2025-12-25T00:00:00Z
    let range = calendar.range(.days(30), today: today, first: nil)
    let starts = calendar.dayStarts(range)
    #expect(starts.count == 31)

    let dayCount = HostSpendStore.dayCount(for: starts)
    // Servers number rows 0..<30 for 31 day boundaries.
    let rows = (0..<30).map { index in
      DayUsage(day: index, agentId: "claude-code", parts: parts(input: (index + 1) * 100, cost: Double(index + 1)))
    }
    let store = HostSpendStore(hosts: ["a": HostSpend(summary: makeSummary(days: rows), day: today)])
    let spend = try #require(
      store.spend(
        for: ["a"], days: dayCount, today: today, calendar: calendar,
        agentName: { $0 }, otherLabel: "Other"))

    #expect(spend.day == today)
    #expect(spend.today == 3_000)
    #expect(spend.todayCost == 30)
    #expect(spend.month == 46_500)
    #expect(spend.days.count == 14)
    #expect(spend.days.last == [3_000])
    #expect(spend.days.first == [1_700])
  }
}
