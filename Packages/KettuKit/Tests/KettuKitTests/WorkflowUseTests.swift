import Foundation
import Testing

@testable import KettuKit

struct WorkflowUseTests {
  private func settings(_ json: String) throws -> MarketSettings {
    try JSONDecoder().decode(MarketSettings.self, from: Data(json.utf8))
  }

  @Test func saysNotInstalledOnlyAfterARead() throws {
    #expect(WorkflowUse.skill("pdf", kept: nil, connected: true, failed: false) == .loading)
    #expect(WorkflowUse.skill("pdf", kept: nil, connected: true, failed: true) == .unread)
    #expect(WorkflowUse.skill("pdf", kept: nil, connected: false, failed: true) == .offline)
    #expect(WorkflowUse.server(nil, kept: nil, connections: [:], connected: true, failed: false) == .loading)
    let kept = try settings(#"{"mcp":[],"skills":[]}"#)
    #expect(WorkflowUse.skill("pdf", kept: kept, connected: true, failed: false) == .notInstalled)
    #expect(WorkflowUse.server(nil, kept: kept, connections: nil, connected: true, failed: true) == .notInstalled)
  }

  @Test func doesNotCallAServerSignedOutWhenConnectionsWereNotRead() throws {
    let kept = try settings(
      #"""
      {"mcp":[{"id":"l","name":"linear","title":"Linear","source":"registry","version":"1","agents":"all","on":true,
      "spec":{"type":"http","url":"https://mcp.example.com","oauth":{"flow":"browser"}}}],"skills":[]}
      """#)
    let server = try #require(kept.mcp.first)
    #expect(WorkflowUse.server(server, kept: kept, connections: nil, connected: true, failed: true) == .signInUnread)
    #expect(WorkflowUse.server(server, kept: kept, connections: [:], connected: true, failed: false) == .notSignedIn)
  }
}
