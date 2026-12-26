import Foundation
import Testing

@testable import KettuKit

/// Which group of the Tasks view a request falls in, as the desktop's `botTaskLists` has it.
struct BotTaskSectionsTests {
  private func request(_ id: String, _ status: String, archived: Bool = false) throws -> BotRequest {
    let json =
      #"{"id":"\#(id)","botId":"b","status":"\#(status)","createdAt":500,"updatedAt":1000,"endedAt":1000,"#
      + #""archivedAt":\#(archived ? "2000" : "null")}"#
    return try JSONDecoder().decode(BotRequest.self, from: Data(json.utf8))
  }

  private func sections(_ requests: [BotRequest]) -> BotTaskSections {
    var utc = Calendar(identifier: .gregorian)
    utc.timeZone = .gmt
    return BotTaskSections.build(from: requests, now: Date(timeIntervalSince1970: 4), calendar: utc)
  }

  @Test func putAwayWorkDoneTodayStaysInToday() throws {
    let lists = sections([try request("a", "delivered", archived: true)])
    #expect(lists.todayDone.map(\.id) == ["a"])
    #expect(lists.needsYou.isEmpty)
    #expect(lists.weekCount == 1)
  }

  @Test func otherPutAwayRequestsStayOut() throws {
    var waiting = try request("w", "delivered", archived: true)
    // Nothing delivers it by itself and nothing was picked, so it waits for the user.
    waiting.delivery = BotDelivery(summary: "Sorted", reportedAt: 1000)
    #expect(waiting.awaitsDeliveryAction)
    let lists = sections([
      waiting, try request("f", "failed", archived: true), try request("r", "running", archived: true),
      try request("u", "waiting_user", archived: true),
    ])
    #expect(lists == BotTaskSections(weekCount: 2))
  }

  @Test func aReceivedRequestIsRunning() throws {
    let lists = sections([try request("a", "received"), try request("b", "queued")])
    #expect(lists.running.map(\.id) == ["a"])
    #expect(lists.queued.map(\.id) == ["b"])
  }
}
