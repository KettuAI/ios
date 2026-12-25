import Foundation
import Testing

@testable import KettuKit

@Suite struct ProjectWorktreeSettingsTests {
  private static let fullHostPayload: JSONObject = [
    "branchTemplate": "feat/{slug}",
    "copy": [".env"],
    "setup": "pnpm install",
    "waitForSetup": true,
    "repositories": ["apps/web", "packages/core"],
    "defaultWorkspace": "local",
    "botsOnCurrentBranch": true,
    "setupMinutes": 30,
    "futureSetting": ["nested": true],
  ]

  @Test func preservesUnmodeledFieldsAcrossRoundTripAndKeepsNullSetup() throws {
    let decoded: ProjectWorktreeSettings = try JSONValue.object(Self.fullHostPayload).decode()
    var edited = decoded
    edited.waitForSetup = false
    edited.setup = nil

    let encoded = try JSONValue(encoding: edited)
    let object = try #require(encoded.objectValue)
    #expect(object["branchTemplate"] == .string("feat/{slug}"))
    #expect(object["copy"] == .array([.string(".env")]))
    #expect(object["setup"] == .null)
    #expect(object["waitForSetup"] == .bool(false))
    #expect(object["repositories"] == .array([.string("apps/web"), .string("packages/core")]))
    #expect(object["defaultWorkspace"] == .string("local"))
    #expect(object["botsOnCurrentBranch"] == .bool(true))
    #expect(object["setupMinutes"] == .int(30))
    #expect(object["futureSetting"] == .object(["nested": .bool(true)]))
  }

  @Test func updateWorktreeSettingsSendsOnlyFourEditableFields() async throws {
    let decoded: ProjectWorktreeSettings = try JSONValue.object(Self.fullHostPayload).decode()
    var edited = decoded
    edited.setup = nil
    edited.waitForSetup = false

    let updatedReply = Self.fullHostPayload.merging(["setup": .null, "waitForSetup": .bool(false)]) { _, new in new }
    let channel = CallRecorder(["projects.updateWorktreeSettings": .object(updatedReply)])
    let client = HostClient(channel: channel)

    let returned = try await client.updateWorktreeSettings("/repo", edited)
    #expect(returned.rest["repositories"] == Self.fullHostPayload["repositories"])
    #expect(returned.rest["defaultWorkspace"] == .string("local"))

    #expect(channel.requests.count == 1)
    let call = try #require(channel.last)
    #expect(call.method == "projects.updateWorktreeSettings")
    #expect(call.params["path"] == .string("/repo"))
    let changes = try #require(call.params["changes"]?.objectValue)
    #expect(Set(changes.keys) == ["branchTemplate", "copy", "setup", "waitForSetup"])
    #expect(changes["setup"] == .null)
    #expect(changes["waitForSetup"] == .bool(false))
  }

  @Test func fallsBackToSetWorktreeSettingsWithRestOnUnknownMethod() async throws {
    let decoded: ProjectWorktreeSettings = try JSONValue.object(Self.fullHostPayload).decode()
    var edited = decoded
    edited.waitForSetup = false

    let channel = CallRecorder(
      errors: ["projects.updateWorktreeSettings": HostRequestError(code: "unknown_method", message: "No method")])
    let client = HostClient(channel: channel)

    _ = try await client.updateWorktreeSettings("/repo", edited)
    #expect(channel.requests.map(\.method) == ["projects.updateWorktreeSettings", "projects.setWorktreeSettings"])
    let fallbackSettings = try #require(channel.requests[1].params["settings"]?.objectValue)
    #expect(fallbackSettings["repositories"] == Self.fullHostPayload["repositories"])
    #expect(fallbackSettings["defaultWorkspace"] == .string("local"))
    #expect(fallbackSettings["botsOnCurrentBranch"] == .bool(true))
    #expect(fallbackSettings["setupMinutes"] == .int(30))
    #expect(fallbackSettings["futureSetting"] == .object(["nested": .bool(true)]))
    #expect(fallbackSettings["waitForSetup"] == .bool(false))
  }

  @Test func doesNotFallBackOnForbiddenOrInvalidParams() async throws {
    let settings = ProjectWorktreeSettings(branchTemplate: "kettu/{slug}", copy: [], setup: nil, waitForSetup: true)
    for code in ["forbidden", "invalid_params"] {
      let channel = CallRecorder(
        errors: ["projects.updateWorktreeSettings": HostRequestError(code: code, message: "Rejected")])
      let client = HostClient(channel: channel)
      do {
        _ = try await client.updateWorktreeSettings("/repo", settings)
        Issue.record("Expected \(code) to be thrown")
      } catch let error as HostRequestError {
        #expect(error.code == code)
      }
      #expect(channel.requests.map(\.method) == ["projects.updateWorktreeSettings"])
    }
  }
}
