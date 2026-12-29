import Foundation
import Testing

@testable import KettuKit

@Suite struct PublisherPagesTests {
  private func page(_ json: String) throws -> CommunityDirectory {
    try JSONDecoder().decode(CommunityDirectory.self, from: Data(json.utf8))
  }

  private let item =
    #"{"id":"a","handle":"h","slug":"a","name":"A","kind":"skill","description":"d","visibility":"public","version":"1","updatedAt":"2026-01-01T00:00:00Z"}"#

  @Test func firstPageIsNotTheTotal() throws {
    var pages = CommunityPages()
    let started = pages.beginLoad(refresh: true)
    let token = try #require(started)
    pages.finishLoad(
      token: token, page: try page(#"{"signedIn":true,"next":"c2","yours":[],"error":null,"items":[\#(item)]}"#))
    #expect(!pages.isComplete)
    #expect(pages.countText(shown: 1) == "1+")
  }

  @Test func totalOfTheServiceIsUsedUntilAllIsRead() throws {
    var pages = CommunityPages()
    let started = pages.beginLoad(refresh: true)
    let token = try #require(started)
    pages.finishLoad(
      token: token,
      page: try page(#"{"signedIn":true,"next":"c2","total":40,"yours":[],"error":null,"items":[\#(item)]}"#))
    #expect(pages.countText(shown: 1) == "40")
    #expect(pages.countText(shown: 3, extra: 2) == "42")

    let next = pages.beginMore()
    let more = try #require(next)
    pages.finishMore(token: more.token, page: try page(#"{"signedIn":true,"next":null,"yours":[],"items":[]}"#))
    #expect(pages.isComplete)
    #expect(pages.countText(shown: 1) == "1")
  }

  @Test func unreachableServiceIsAnErrorRatherThanAnEmptyPage() throws {
    var pages = CommunityPages()
    let started = pages.beginLoad(refresh: true)
    let token = try #require(started)
    pages.finishLoad(
      token: token, page: try page(#"{"signedIn":true,"next":null,"yours":[],"items":[],"error":"Unavailable"}"#))
    #expect(pages.error == "Unavailable")
    #expect(!pages.read)
    #expect(!pages.isComplete)
  }
}
