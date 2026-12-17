import Foundation
import Testing

@testable import KettuKit

/// A merged page is compared before the usage page publishes it, so an unchanged read never
/// invalidates the figures.
struct UsagePageEqualityTests {
  private let calendar = UsageCalendar(Calendar(identifier: .gregorian))
  private let host = UsageHostSlot(id: "a", isConnected: true)

  private func summary(tokens: Int) -> UsageSummary {
    var parts = TokenParts()
    parts.input = tokens
    return UsageSummary(
      days: [DayUsage(day: 0, agentId: "codex", parts: parts)],
      models: [], projects: [], sources: [:], first: 0, agents: ["codex"], pricesAsOf: "2026-01-01")
  }

  private func page(tokens: Int, to: Double = 86_400_000) -> UsagePage {
    UsagePage(
      calendar: calendar, today: 0, starts: [0, to], range: DayRange(from: 0, to: to),
      summary: summary(tokens: tokens), hours: nil, clock: DayRange(from: 0, to: to))
  }

  private func status(scanned: Int) -> UsageStatus {
    UsageStatus(
      fromComputer: true, scanning: ScanProgress(files: 4, bytes: 10, doneFiles: scanned, doneBytes: scanned),
      recordSince: nil, logs: [], unavailable: false)
  }

  private func merged(_ page: UsagePage, _ status: UsageStatus) -> UsagePageMerge.Result {
    UsagePageMerge.merge(hosts: [host], pages: ["a": page], statuses: ["a": status], latest: "a")
  }

  @Test func identicalMergesCompareEqual() {
    let first = merged(page(tokens: 5), status(scanned: 1))
    let second = merged(page(tokens: 5), status(scanned: 1))
    #expect(first.page == second.page)
    #expect(first.status == second.status)
    #expect(first.used == second.used)
  }

  @Test func changedFiguresCompareNotEqual() {
    let base = merged(page(tokens: 5), status(scanned: 1))
    #expect(base.page != merged(page(tokens: 6), status(scanned: 1)).page)
    #expect(base.page != merged(page(tokens: 5, to: 2 * 86_400_000), status(scanned: 1)).page)
    #expect(base.status != merged(page(tokens: 5), status(scanned: 2)).status)
  }
}
