import Foundation
import Testing

@testable import KettuKit

@Suite struct MarketTextMatchTests {
  private let locales = #""locales":{"zh-CN":{"name":"笔记搜索","description":"按含义检索你的笔记"}}"#

  private func decode<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
    try JSONDecoder().decode(type, from: Data(json.utf8))
  }

  @Test func everyWordHasToAppearInAnyOrder() {
    let parts: [String?] = ["Notes search", nil, "Finds your Markdown notes"]
    #expect(MarketTextMatch.matches(parts, query: "markdown  Notes"))
    #expect(!MarketTextMatch.matches(parts, query: "notes calendar"))
    #expect(MarketTextMatch.matches(parts, query: " "))
  }

  @Test func communityItemIsFoundByItsTranslation() throws {
    let item = try decode(
      CommunityItem.self,
      #"{"id":"a","handle":"lena","slug":"notes-search","name":"Notes search","kind":"mcp-server","description":"d","visibility":"public","version":"1","updatedAt":"2026-01-01T00:00:00Z",\#(locales)}"#
    )
    #expect(MarketTextMatch.matches(item.searchParts, query: "笔记搜索"))
    #expect(MarketTextMatch.matches(item.searchParts, query: "含义 笔记"))
    #expect(MarketTextMatch.matches(item.searchParts, query: "lena notes"))
  }

  @Test func catalogServerAndSkillAreFoundByTheirTranslations() throws {
    let server = try decode(
      CatalogServer.self,
      #"{"id":"s","title":"Notes","publisher":"P","official":true,"description":"d","version":"1","spec":{"type":"http","url":"https://a.example"},\#(locales)}"#
    )
    let skill = try decode(
      CatalogSkill.self,
      #"{"id":"k","name":"notes","publisher":"P","official":true,"description":"d","repository":"r","path":"p",\#(locales)}"#
    )
    #expect(MarketTextMatch.matches(server.searchParts, query: "笔记搜索"))
    #expect(MarketTextMatch.matches(skill.searchParts, query: "笔记搜索"))
  }
}
