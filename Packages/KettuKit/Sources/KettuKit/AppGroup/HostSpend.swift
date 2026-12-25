import Foundation

/// One computer's daily token totals saved in the App Group container so an offline computer keeps
/// its last numbers in the Usage widget after the app restarts.
public struct HostSpend: Codable, Hashable, Sendable {
  public struct Row: Codable, Hashable, Sendable {
    public var day: Int
    /// Underlying harness identifier (e.g. `claude-code`, `codex`), without account suffixes.
    public var agent: String
    public var tokens: Int
    public var cost: Double?

    public init(day: Int, agent: String, tokens: Int, cost: Double? = nil) {
      self.day = day
      self.agent = agent
      self.tokens = tokens
      self.cost = cost
    }
  }

  /// Start of the local day (in milliseconds) for which `rows` were indexed.
  public var day: Double
  public var rows: [Row]

  public init(day: Double, rows: [Row]) {
    self.day = day
    self.rows = rows
  }

  /// Keeps only the day index, harness identifier, token total, and optional cost from a summary.
  public init(summary: UsageSummary, day: Double) {
    self.day = day
    let grouped = Dictionary(grouping: summary.days) {
      DayKey(day: $0.day, agent: AgentProviderRouting.harnessId(of: $0.agentId))
    }
    rows = grouped.keys.sorted { ($0.day, $0.agent) < ($1.day, $1.agent) }.map { key in
      let items = grouped[key] ?? []
      let tokens = items.reduce(0) { $0 + $1.parts.total }
      let costs = items.compactMap(\.parts.cost)
      return Row(day: key.day, agent: key.agent, tokens: tokens, cost: costs.isEmpty ? nil : costs.reduce(0, +))
    }
  }

  private struct DayKey: Hashable {
    let day: Int
    let agent: String
  }
}

/// Per-computer spend readings persisted alongside `usage.json`.
public struct HostSpendStore: Codable, Hashable, Sendable {
  public var hosts: [String: HostSpend]

  public init(hosts: [String: HostSpend] = [:]) {
    self.hosts = hosts
  }

  /// Number of day buckets bounded by `dayStarts` (`n` days have `n + 1` boundaries).
  public static func dayCount(for dayStarts: [Double]) -> Int {
    max(0, dayStarts.count - 1)
  }

  /// Reads `file` once and reports whether an existing file could not be read as bytes.
  /// Callers skip writing when `locked` is true so an unreadable file is not overwritten.
  public static func readForUpdate(
    _ file: AppGroupFile<HostSpendStore>
  ) -> (store: HostSpendStore?, locked: Bool) {
    guard FileManager.default.fileExists(atPath: file.url.path) else { return (nil, false) }
    guard let data = try? Data(contentsOf: file.url) else { return (nil, true) }
    return (try? JSONDecoder().decode(HostSpendStore.self, from: data), false)
  }

  /// Drops saved readings for computers no longer present. Returns true if anything was removed.
  @discardableResult
  public mutating func prune(keeping activeIds: Set<String>) -> Bool {
    let before = hosts.count
    hosts = hosts.filter { activeIds.contains($0.key) }
    return hosts.count != before
  }

  /// Aggregates saved rows for `includedIds` into a `UsageSnapshot.Spend`, shifting each host's
  /// day indices back by whole local calendar days since its reading was taken.
  public func spend(
    for includedIds: Set<String>,
    days: Int,
    today: Double,
    calendar: UsageCalendar = UsageCalendar(),
    agentName: (String) -> String,
    otherLabel: String
  ) -> UsageSnapshot.Spend? {
    let entries = hosts.filter { includedIds.contains($0.key) }.map(\.value)
    guard !entries.isEmpty else { return nil }
    var rows: [HostSpend.Row] = []
    for entry in entries {
      let shift = calendarDayShift(from: entry.day, to: today, calendar: calendar.calendar)
      for row in entry.rows {
        let shifted = row.day - shift
        guard shifted >= 0, shifted < days else { continue }
        rows.append(HostSpend.Row(day: shifted, agent: row.agent, tokens: row.tokens, cost: row.cost))
      }
    }
    func total(_ list: [HostSpend.Row]) -> (tokens: Int, cost: Double?) {
      let costs = list.compactMap(\.cost)
      return (list.reduce(0) { $0 + $1.tokens }, costs.isEmpty ? nil : costs.reduce(0, +))
    }
    let byAgent = Dictionary(grouping: rows, by: \.agent)
    let ranked = byAgent.map { ($0.key, total($0.value).tokens) }.sorted {
      $0.1 != $1.1 ? $0.1 > $1.1 : $0.0 < $1.0
    }.map(\.0)
    let shown = Array(ranked.prefix(ranked.count > 5 ? 4 : 5))
    let first = days - UsageSnapshot.Spend.shownDays
    let bars = (first..<days).map { day in
      let ofDay = rows.filter { $0.day == day }
      var parts = shown.map { agent in
        ofDay.filter { $0.agent == agent }.reduce(0) { $0 + $1.tokens }
      }
      if ranked.count > 5 {
        parts.append(ofDay.filter { !shown.contains($0.agent) }.reduce(0) { $0 + $1.tokens })
      }
      return parts
    }
    let now = total(rows.filter { $0.day == days - 1 })
    let month = total(rows)
    return UsageSnapshot.Spend(
      days: bars,
      agents: shown.map(agentName) + (ranked.count > 5 ? [otherLabel] : []),
      today: now.tokens, todayCost: now.cost, month: month.tokens, monthCost: month.cost, day: today)
  }

  private func calendarDayShift(from start: Double, to end: Double, calendar: Calendar) -> Int {
    guard start.isFinite, end.isFinite else { return 0 }
    let fromDate = calendar.startOfDay(for: Date(timeIntervalSince1970: start / 1000))
    let toDate = calendar.startOfDay(for: Date(timeIntervalSince1970: end / 1000))
    return max(0, calendar.dateComponents([.day], from: fromDate, to: toDate).day ?? 0)
  }
}

extension AppGroupFile {
  /// Per-computer daily token totals for the Usage widget. Uses the same protection level as
  /// `usage.json` so readings remain available once the device is first unlocked.
  public static func spend(in folder: URL) -> Self where Value == HostSpendStore {
    Self(
      url: folder.appending(path: "usage-spend.json"),
      protection: .completeFileProtectionUntilFirstUserAuthentication)
  }
}
