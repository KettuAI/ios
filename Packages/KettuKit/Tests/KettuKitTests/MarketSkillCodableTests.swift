import Foundation
import Testing

@testable import KettuKit

@Suite struct MarketSkillCodableTests {
  @Test func preservesDisplayNameCopyAndUnknownFieldsAcrossRoundTrip() throws {
    let raw: JSONObject = [
      "id": "local:abc123",
      "name": "my-skill",
      "displayName": "My Skill",
      "description": "Helps with tasks",
      "source": "local",
      "origin": "/path/to/skill",
      "version": .null,
      "agents": "all",
      "on": true,
      "copy": "0123456789abcdef",
      "futureField": ["enabled": true],
    ]

    var skill: MarketSkill = try JSONValue.object(raw).decode()
    skill.on = false
    skill.agents = .some(["claude-code"])

    let encoded = try JSONValue(encoding: skill)
    let object = try #require(encoded.objectValue)
    #expect(object["id"] == .string("local:abc123"))
    #expect(object["name"] == .string("my-skill"))
    #expect(object["displayName"] == .string("My Skill"))
    #expect(object["description"] == .string("Helps with tasks"))
    #expect(object["source"] == .string("local"))
    #expect(object["origin"] == .string("/path/to/skill"))
    #expect(object["version"] == .null)
    #expect(object["agents"] == .array([.string("claude-code")]))
    #expect(object["on"] == .bool(false))
    #expect(object["copy"] == .string("0123456789abcdef"))
    #expect(object["futureField"] == .object(["enabled": .bool(true)]))
  }

  @Test func omitsAbsentOptionalFieldsAndKeepsNullVersion() throws {
    let raw: JSONObject = [
      "id": "owner/repo:helper",
      "name": "helper",
      "description": "Helper skill",
      "source": "catalog",
      "origin": "https://github.com/owner/repo",
      "version": .null,
      "agents": "all",
      "on": true,
    ]

    let skill: MarketSkill = try JSONValue.object(raw).decode()
    let encoded = try JSONValue(encoding: skill)
    let object = try #require(encoded.objectValue)
    #expect(object["version"] == .null)
    #expect(object["displayName"] == nil)
    #expect(object["copy"] == nil)
    #expect(skill.rest.isEmpty)
  }
}
