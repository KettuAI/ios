import CoreGraphics
import Foundation
import Testing

@testable import KettuKit

@Suite("UsageChartSafety")
struct UsageChartSafetyTests {
  private static func utcCalendar() -> UsageCalendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .gmt
    calendar.firstWeekday = 1
    return UsageCalendar(calendar)
  }

  private static func sampleParts(tokens: Int = 1_000, requests: Int = 5, cost: Double? = 0.25) -> TokenParts {
    var parts = TokenParts()
    parts.input = tokens / 2
    parts.output = tokens - parts.input
    parts.requests = requests
    parts.turns = requests
    parts.cost = cost
    return parts
  }

  private static func samplePage(
    calendar: UsageCalendar,
    today: Double,
    daysCount: Int = 1,
    agentId: String = "claude-code",
    tokens: Int = 1_000,
    withHours: Bool = true,
    first: Double? = nil
  ) -> UsagePage {
    let range = calendar.range(.days(daysCount), today: today, first: first)
    let starts = calendar.dayStarts(range)
    let dayRows =
      tokens > 0
      ? [DayUsage(day: max(0, starts.count - 2), agentId: agentId, parts: sampleParts(tokens: tokens))]
      : []
    let models =
      tokens > 0
      ? [ModelUsage(agentId: agentId, model: "claude-sonnet", parts: sampleParts(tokens: tokens))]
      : []
    let summary = UsageSummary(
      days: dayRows,
      clock: tokens > 0 ? [HourUsage(hour: 9, agentId: agentId, parts: sampleParts(tokens: tokens))] : [],
      models: models,
      projects: [],
      sources: [agentId: .log],
      first: first ?? (tokens > 0 ? range.from : nil),
      agents: tokens > 0 ? [agentId] : [],
      pricesAsOf: "2026-12-01"
    )
    let hours: UsagePage.HourlySummary? =
      withHours && calendar.isOneDay(range)
      ? UsagePage.HourlySummary(
        starts: calendar.hourStarts(range),
        summary: UsageSummary(
          days: tokens > 0 ? [DayUsage(day: 9, agentId: agentId, parts: sampleParts(tokens: tokens))] : [],
          models: [],
          projects: [],
          sources: [agentId: .log],
          first: summary.first,
          agents: summary.agents,
          pricesAsOf: "2026-12-01"
        )
      )
      : nil
    return UsagePage(
      calendar: calendar,
      today: today,
      starts: starts,
      range: range,
      summary: summary,
      hours: hours,
      clock: calendar.clockRange(range)
    )
  }

  // MARK: - Offline Host Switching & Merge

  @Test func switchingFromOnlineToUncachedOfflineHostClearsPageWithoutLeakingOnlineData() {
    let calendar = Self.utcCalendar()
    let today = calendar.day(of: 1_765_152_000_000)
    let onlinePage = Self.samplePage(calendar: calendar, today: today, agentId: "claude-code", tokens: 50_000)
    let onlineStatus = UsageStatus(
      fromComputer: true, scanning: nil, recordSince: today, logs: [], unavailable: false)

    let pages: [String: UsagePage] = ["host-online": onlinePage]
    let statuses: [String: UsageStatus] = ["host-online": onlineStatus]

    // Switching to an offline host that has never been read yields an empty merge rather than
    // carrying over the previous online host's page, status, or agent list.
    let result = UsagePageMerge.merge(
      hosts: [UsageHostSlot(id: "host-offline", isConnected: false)],
      pages: pages,
      statuses: statuses,
      latest: "host-online"
    )
    #expect(result.page == nil)
    #expect(result.status == nil)
    #expect(result.used.isEmpty)
  }

  @Test func switchingToCachedOfflineHostResolvesCachedRangeAndIsolatesFromOnlineHost() {
    let calendar = Self.utcCalendar()
    let today = calendar.day(of: 1_765_152_000_000)
    let yesterday = calendar.add(days: -1, to: today)

    let onlinePage = Self.samplePage(
      calendar: calendar, today: today, daysCount: 1, agentId: "claude-code", tokens: 40_000, withHours: true)
    let offlineCached = Self.samplePage(
      calendar: calendar, today: yesterday, daysCount: 7, agentId: "codex", tokens: 12_000, withHours: false)

    let pages = ["host-online": onlinePage, "host-offline": offlineCached]

    // In All view, the online host leads and incompatible cached ranges are not mixed into its starts.
    let allResult = UsagePageMerge.merge(
      hosts: [
        UsageHostSlot(id: "host-online", isConnected: true),
        UsageHostSlot(id: "host-offline", isConnected: false),
      ],
      pages: pages,
      statuses: [:],
      latest: "host-online"
    )
    #expect(allResult.page?.range == onlinePage.range)
    #expect(allResult.page?.hours != nil)
    #expect(allResult.page?.summary.agents == ["claude-code"])

    // Switching directly to the offline host displays its cached 7-day page cleanly.
    let offlineOnly = UsagePageMerge.merge(
      hosts: [UsageHostSlot(id: "host-offline", isConnected: false)],
      pages: pages,
      statuses: [:],
      latest: "host-online"
    )
    #expect(offlineOnly.page?.range == offlineCached.range)
    #expect(offlineOnly.page?.hours == nil)
    #expect(offlineOnly.page?.summary.agents == ["codex"])
    #expect(offlineOnly.used == ["host-offline": ["codex"]])
  }

  @Test func mergingMatchingOnlineAndOfflineCachedPagesSumsDayAndHourSummaries() throws {
    let calendar = Self.utcCalendar()
    let today = calendar.day(of: 1_765_152_000_000)
    let onlinePage = Self.samplePage(
      calendar: calendar, today: today, daysCount: 1, agentId: "claude-code", tokens: 20_000, withHours: true)
    let offlinePage = Self.samplePage(
      calendar: calendar, today: today, daysCount: 1, agentId: "codex", tokens: 10_000, withHours: true)

    let merged = UsagePageMerge.merge(
      hosts: [
        UsageHostSlot(id: "online", isConnected: true),
        UsageHostSlot(id: "offline", isConnected: false),
      ],
      pages: ["online": onlinePage, "offline": offlinePage],
      statuses: [:],
      latest: "online"
    )

    let page = try #require(merged.page)
    #expect(page.summary.agents == ["claude-code", "codex"])
    let totals = page.days(agent: nil)
    #expect(totals.reduce(0) { $0 + $1.total } == 30_000)
    let hourTotals = page.hourTotals(agent: nil) ?? []
    #expect(hourTotals.reduce(0) { $0 + $1.total } == 30_000)
  }

  @Test func offlineCachedEmptySummaryProducesValidNonCrashingTrendAndDonutLayouts() {
    let calendar = Self.utcCalendar()
    let today = calendar.day(of: 1_765_152_000_000)
    let yesterday = calendar.add(days: -1, to: today)
    let cachedEmpty = Self.samplePage(
      calendar: calendar, today: yesterday, daysCount: 1, agentId: "claude-code", tokens: 0, withHours: false,
      first: calendar.add(days: -10, to: yesterday))

    let days = cachedEmpty.days(agent: nil)
    let trend = calendar.trend(days, range: cachedEmpty.range)
    let layout = UsageChartSafety.trendLayout(bars: trend.bars, series: [], now: today)
    #expect(layout.segments.isEmpty)
    #expect(layout.stubs.isEmpty)
    #expect(!layout.hasSelectableBars)
    #expect(layout.top == 1)
    #expect(layout.xDomain.lowerBound < layout.xDomain.upperBound)
    #expect(layout.yDomain.lowerBound < layout.yDomain.upperBound)
  }

  // MARK: - Chart Scale, Domain & Overlay Safety

  @Test func scaleTopAndDomainsRemainStrictlyFiniteAndPositiveForDegenerateInputs() {
    let badInputs: [Double] = [
      0, -1, -1e9, .nan, .infinity, -.infinity, .leastNonzeroMagnitude, .greatestFiniteMagnitude,
    ]
    for input in badInputs {
      let top = UsageChartSafety.scaleTop(input)
      #expect(top.isFinite)
      #expect(top > 0)
      let yDomain = UsageChartSafety.yDomain(maxValue: input)
      #expect(yDomain.lowerBound == 0)
      #expect(yDomain.upperBound.isFinite && yDomain.upperBound > 0)
      let ticks = UsageChartSafety.yTicks(top: top)
      #expect(ticks.count == 3)
      #expect(ticks.allSatisfy { $0.isFinite })
    }

    #expect(UsageChartSafety.scaleTop(1_950_000) == 2_000_000)
    #expect(UsageChartSafety.scaleTop(6_200_000) == 7_000_000)

    for count in [-10, 0, 1, 7, 24, 365] {
      let xDomain = UsageChartSafety.xDomain(barCount: count)
      #expect(xDomain.lowerBound.isFinite && xDomain.upperBound.isFinite)
      #expect(xDomain.lowerBound < xDomain.upperBound)
    }
  }

  @Test func trendLayoutSanitizesNaNInfinityNegativeAndDuplicateSeries() {
    let now = 1_765_152_000_000.0
    let bars = [
      TrendBar(
        from: now - 7_200_000,
        to: now - 3_600_000,
        total: .nan,
        byAgent: ["a": 100, "b": .nan, "c": .infinity, "d": -50]
      ),
      TrendBar(
        from: now + 3_600_000,
        to: now + 7_200_000,
        total: 0,
        byAgent: [:]
      ),
      TrendBar(
        from: now - 3_600_000,
        to: now,
        total: 0,
        byAgent: [:]
      ),
    ]

    let layout = UsageChartSafety.trendLayout(bars: bars, series: ["a", "a", "b", "c", "d"], now: now)
    #expect(layout.segments.count == 1)
    #expect(layout.segments[0] == UsageChartSafety.TrendSegment(index: 0, agent: "a", from: 0, to: 100))
    #expect(layout.stubs == [1])
    #expect(layout.empty == [2])
    #expect(layout.top == 100)
    #expect(layout.hasSelectableBars)

    // Empty bars still yield valid non-degenerate domains and disable interactive selection.
    let emptyLayout = UsageChartSafety.trendLayout(bars: [], series: ["a"], now: now)
    #expect(emptyLayout.segments.isEmpty)
    #expect(!emptyLayout.hasSelectableBars)
    #expect(emptyLayout.xDomain == (-0.5)...0.5)
    #expect(emptyLayout.yDomain == 0...1)
  }

  @Test func positiveTotalAndHourBandsAndOverlayFrameRejectCorruptGeometry() {
    #expect(UsageChartSafety.positiveTotal(of: [0, -10, .nan, .infinity, 12.5, 7.5]) == 20)
    #expect(UsageChartSafety.positiveTotal(of: [0, -1, .nan, .infinity]) == 0)

    // Midnight wrap splits into two ascending bands with distinct `from` keys.
    let wrapped = UsageChartSafety.hourBands(from: 20, length: 9)
    #expect(wrapped == [UsageChartSafety.HourBand(from: 20, to: 24), UsageChartSafety.HourBand(from: 0, to: 5)])
    // Negative and out-of-range starts normalize cleanly into 0..<24.
    let negative = UsageChartSafety.hourBands(from: -3, length: 9)
    #expect(negative == [UsageChartSafety.HourBand(from: 21, to: 24), UsageChartSafety.HourBand(from: 0, to: 6)])
    let clampedLen = UsageChartSafety.hourBands(from: 5, length: 0)
    #expect(clampedLen == [UsageChartSafety.HourBand(from: 5, to: 6)])

    // Null, infinite, zero, and NaN overlay inputs return nil instead of invalid coordinates.
    let validPlot = CGRect(x: 24, y: 8, width: 280, height: 100)
    #expect(UsageChartSafety.overlayBandFrame(startX: 10, endX: 90, plotFrame: .null) == nil)
    #expect(UsageChartSafety.overlayBandFrame(startX: 10, endX: 90, plotFrame: .infinite) == nil)
    #expect(UsageChartSafety.overlayBandFrame(startX: 10, endX: 90, plotFrame: .zero) == nil)
    #expect(UsageChartSafety.overlayBandFrame(startX: .nan, endX: 90, plotFrame: validPlot) == nil)
    #expect(UsageChartSafety.overlayBandFrame(startX: 10, endX: .infinity, plotFrame: validPlot) == nil)
    #expect(UsageChartSafety.overlayBandFrame(startX: 10, endX: 11, plotFrame: validPlot) == nil)

    let validFrame = UsageChartSafety.overlayBandFrame(startX: 20, endX: 100, plotFrame: validPlot)
    #expect(validFrame == UsageChartSafety.OverlayBandFrame(width: 78, centerX: 84, y: 112))
  }

  // MARK: - UsageCalendar Edge & Corrupt Data Defenses

  @Test func usageCalendarHandlesEmptyStartsInvertedRangesAndNonFiniteValuesWithoutTrapping() {
    let calendar = Self.utcCalendar()
    let today = calendar.day(of: 1_765_152_000_000)

    // Empty and non-finite hour starts never trap in hoursSoFar or hourBars.
    let emptyRange = calendar.hoursSoFar([], now: today)
    #expect(emptyRange == DayRange(from: today, to: today))
    let nanStartsRange = calendar.hoursSoFar([.nan, .infinity], now: .nan)
    #expect(nanStartsRange == DayRange(from: 0, to: 0))

    let orphanHour = DayTotal(day: today, total: 100, parts: Self.sampleParts(tokens: 100))
    let safeHourBars = calendar.hourBars([orphanHour], starts: [])
    #expect(safeHourBars.count == 1)
    #expect(safeHourBars[0].from == today)
    #expect(safeHourBars[0].to > safeHourBars[0].from)

    // Inverted custom ranges and non-positive day counts normalize to valid ascending ranges.
    let earlier = calendar.add(days: -5, to: today)
    let invertedCustom = calendar.range(.custom(from: today, to: earlier), today: today, first: nil)
    #expect(invertedCustom.from < invertedCustom.to)
    #expect(invertedCustom.from == earlier)

    let zeroDays = calendar.range(.days(0), today: today, first: nil)
    #expect(zeroDays.from < zeroDays.to)

    let nanAll = calendar.range(.all, today: today, first: .nan)
    #expect(nanAll.from == today && nanAll.to > today)

    // Inverted / non-finite dayStarts & hourStarts terminate cleanly.
    #expect(calendar.dayStarts(DayRange(from: today, to: earlier)) == [today])
    #expect(calendar.dayStarts(DayRange(from: .nan, to: today)).isEmpty)
    #expect(calendar.hourStarts(DayRange(from: today, to: earlier)) == [today])
    #expect(calendar.hourStarts(DayRange(from: .nan, to: today)).isEmpty)

    // Non-finite days(from:to:) never traps on Int conversion.
    #expect(calendar.days(from: .nan, to: today) == 0)
    #expect(calendar.days(from: today, to: .infinity) == 0)

    // Short starts array in dayTotals returns empty safely.
    let emptySummary = UsageSummary(
      days: [], models: [], projects: [], sources: [:], first: nil, agents: [], pricesAsOf: "")
    #expect(calendar.dayTotals(emptySummary, starts: [], agent: nil).isEmpty)
    #expect(calendar.dayTotals(emptySummary, starts: [today], agent: nil).isEmpty)
  }

  @Test func breakdownsHeatLevelsAndClockMetricsSurviveNaNAndNegativeCosts() {
    var nanParts = Self.sampleParts(tokens: 500, cost: nil)
    nanParts.cost = .nan
    var infParts = Self.sampleParts(tokens: 300, cost: nil)
    infParts.cost = .infinity
    var negParts = Self.sampleParts(tokens: 200, cost: nil)
    negParts.cost = -12.5
    let goodParts = Self.sampleParts(tokens: 400, cost: 1.5)

    let summary = UsageSummary(
      days: [],
      clock: [
        HourUsage(hour: -1, agentId: "a", parts: goodParts),
        HourUsage(hour: 24, agentId: "a", parts: goodParts),
        HourUsage(hour: 10, agentId: "a", parts: nanParts),
        HourUsage(hour: 11, agentId: "a", parts: goodParts),
      ],
      models: [
        ModelUsage(agentId: "a", model: "m-nan", parts: nanParts),
        ModelUsage(agentId: "a", model: "m-inf", parts: infParts),
        ModelUsage(agentId: "a", model: "m-neg", parts: negParts),
        ModelUsage(agentId: "a", model: "m-good", parts: goodParts),
      ],
      projects: [],
      sources: [:],
      first: nil,
      agents: ["a"],
      pricesAsOf: ""
    )

    // Ranking with NaN/Infinity/negative costs maintains strict weak ordering without trapping.
    let rows = UsageCalendar.modelRows(summary, agent: nil, metric: .cost)
    #expect(rows.count == 4)
    #expect(rows.first?.key == "m-good")
    #expect(rows.first?.value == 1.5)
    #expect(rows.allSatisfy { row in row.value.map { $0.isFinite && $0 >= 0 } ?? true })

    // Out-of-bounds clock hours and NaN costs are filtered cleanly.
    let hourValues = UsageCalendar.hourValues(summary.clock, agent: nil, metric: .cost)
    #expect(hourValues.count == 24)
    #expect(hourValues.allSatisfy { $0.isFinite && $0 >= 0 })
    #expect(hourValues[11] == 1.5)
    let busiest = UsageCalendar.busiestHours(hourValues)
    #expect(busiest != nil)
    #expect(busiest?.share == 1.0)
    #expect(UsageCalendar.busiestHours([], length: 9) == nil)
    #expect(UsageCalendar.busiestHours([.nan, -1, 0], length: 9) == nil)

    // Heat levels sanitize NaN, infinities, and negatives cleanly.
    let levels = UsageCalendar.heatLevels([0, -5, .nan, .infinity, 10, 20, 30, 40, 50])
    #expect(levels == [0, 0, 0, 0, 1, 1, 2, 3, 4])
  }
}
