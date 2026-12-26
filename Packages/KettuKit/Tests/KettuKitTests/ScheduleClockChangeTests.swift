import Foundation
import Testing

@testable import KettuKit

@Suite struct ScheduleClockChangeTests {
  private static let zone = TimeZone(identifier: "America/New_York")!

  /// A New York wall clock time, in milliseconds.
  private func at(_ month: Int, _ day: Int, _ hour: Int = 12, _ minute: Int = 0) throws -> Double {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = Self.zone
    let parts = DateComponents(year: 2027, month: month, day: day, hour: hour, minute: minute)
    return try #require(calendar.date(from: parts)).timeIntervalSince1970 * 1000
  }

  @Test(arguments: ["0 * * * *", "@hourly", "*/15 * * * *", "0 2,3 * * *"])
  func savesAcrossTheSpringChange(expression: String) throws {
    let schedule = Schedule.cron(expression: expression)
    for day in 6...14 {
      let now = try at(3, day, 0, 30)
      #expect(schedule.problem(now: now, timeZone: Self.zone) == nil, "March \(day)")
    }
  }

  @Test func listsTheSkippedHourOnce() throws {
    let runs = Schedule.cron(expression: "0 * * * *")
      .nextRuns(after: try at(3, 14, 0, 30), count: 3, timeZone: Self.zone)
    #expect(runs.map(\.at) == [try at(3, 14, 1), try at(3, 14, 3), try at(3, 14, 4)])
    #expect(runs.map(\.shift) == [nil, .gap, nil])
  }

  @Test(arguments: ["0 * * * *", "*/15 * * * *", "0 1,2 * * *"])
  func savesAcrossTheAutumnChange(expression: String) throws {
    let schedule = Schedule.cron(expression: expression)
    #expect(schedule.problem(now: try at(11, 6), timeZone: Self.zone) == nil)
    let runs = schedule.nextRuns(after: try at(11, 7, 0, 30), count: 12, timeZone: Self.zone)
    #expect(zip(runs, runs.dropFirst()).allSatisfy { $1.at - $0.at >= Schedule.minGap })
  }

  @Test(arguments: ["0,2 * * * *", "* * * * *", "0,58 * * * *"])
  func stillRefusesRunsTooClose(expression: String) throws {
    let problem = Schedule.cron(expression: expression).problem(now: try at(3, 10), timeZone: Self.zone)
    #expect(problem?.reason == .frequent)
  }
}
