import Foundation
import Testing

@testable import KettuKit

@Suite(.timeLimit(.minutes(1))) struct ProtectedPreferenceTests {
  private let folder = FileManager.default.temporaryDirectory.appending(path: "prefs-\(UUID().uuidString)")
  private var plistURL: URL { folder.appending(path: "test.plist") }

  private func writePlist(_ dict: [String: Any]) throws {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    try PropertyListSerialization.data(fromPropertyList: dict, format: .binary, options: 0).write(to: plistURL)
  }

  private func lock(_ url: URL, _ locked: Bool = true) throws {
    try FileManager.default.setAttributes([.posixPermissions: locked ? 0 : 0o600], ofItemAtPath: url.path)
  }

  @Test func readsRealRelayPreferenceWheneverPlistIsReadableAndFailsClosedWhenUnreadable() throws {
    let suite = "sh.kettu.test.\(UUID().uuidString)"
    let defaults = try #require(UserDefaults(suiteName: suite))
    defer {
      defaults.removePersistentDomain(forName: suite)
      try? FileManager.default.removeItem(at: folder)
    }

    // Absent plist: unset -> default relay allowed.
    let absent: PreferenceLookup<Bool> = PreferenceLookup.read("relayOn", from: defaults, plistURL: plistURL)
    #expect(absent == .unset)
    #expect(absent.relayAllowed == true)

    // Plist readable, key missing: unset -> default relay allowed.
    try writePlist(["other": true])
    let missing: PreferenceLookup<Bool> = PreferenceLookup.read("relayOn", from: defaults, plistURL: plistURL)
    #expect(missing == .unset)
    #expect(missing.relayAllowed == true)

    // Plist readable, relayOn true -> allowed.
    try writePlist(["relayOn": true])
    let enabled: PreferenceLookup<Bool> = PreferenceLookup.read("relayOn", from: defaults, plistURL: plistURL)
    #expect(enabled == .value(true))
    #expect(enabled.relayAllowed == true)

    // Plist readable, relayOn false -> disallowed.
    try writePlist([
      "relayOn": false,
      "preferredRelay": "official:eu",
      "homeHostOrder": ["h1", "h2"],
    ])
    let disabled: PreferenceLookup<Bool> = PreferenceLookup.read("relayOn", from: defaults, plistURL: plistURL)
    #expect(disabled == .value(false))
    #expect(disabled.relayAllowed == false)
    #expect(
      PreferenceLookup<String>.read("preferredRelay", from: defaults, plistURL: plistURL) == .value("official:eu"))
    #expect(
      PreferenceLookup<[String]>.read("homeHostOrder", from: defaults, plistURL: plistURL) == .value(["h1", "h2"]))

    // Unreadable plist: fails closed even if defaults cached true.
    defaults.set(true, forKey: "relayOn")
    try lock(plistURL)
    let locked: PreferenceLookup<Bool> = PreferenceLookup.read("relayOn", from: defaults, plistURL: plistURL)
    #expect(locked == .unreadable)
    #expect(locked.relayAllowed == false)

    // Readable again with stale missing defaults: reads directly from plist.
    try lock(plistURL, false)
    defaults.removeObject(forKey: "relayOn")
    let afterUnlock: PreferenceLookup<Bool> = PreferenceLookup.read("relayOn", from: defaults, plistURL: plistURL)
    #expect(afterUnlock == .value(false))
    #expect(afterUnlock.relayAllowed == false)

    // Unflushed in-memory write while plist is readable takes effect immediately.
    defaults.set(true, forKey: "relayOn")
    let unflushed: PreferenceLookup<Bool> = PreferenceLookup.read("relayOn", from: defaults, plistURL: plistURL)
    #expect(unflushed == .value(true))
    #expect(unflushed.relayAllowed == true)
  }

  @Test func resolvesOrderArraysAcrossUnlockWithoutDroppingHiddenSlots() {
    let stillLocked = HomeSequenceOrder.resolveAfterUnlock(
      saved: .unreadable, current: ["b"], edited: true, removedHostIds: ["a"], matchPrefix: false)
    #expect(stillLocked == (["b"], false, true))

    let unset = HomeSequenceOrder.resolveAfterUnlock(
      saved: .unset, current: [], edited: false, removedHostIds: [], matchPrefix: false)
    #expect(unset == ([], false, false))

    let restored = HomeSequenceOrder.resolveAfterUnlock(
      saved: .value(["a", "b", "other"]), current: [], edited: false, removedHostIds: [], matchPrefix: false)
    #expect(restored == (["a", "b", "other"], false, false))

    let reordered = HomeSequenceOrder.resolveAfterUnlock(
      saved: .value(["a", "other", "b"]), current: ["b", "a"], edited: true, removedHostIds: [], matchPrefix: false)
    #expect(reordered == (["b", "other", "a"], true, false))

    let removedHost = HomeSequenceOrder.resolveAfterUnlock(
      saved: .value(["a", "b", "c"]), current: [], edited: false, removedHostIds: ["b"], matchPrefix: false)
    #expect(removedHost == (["a", "c"], true, false))

    let removedProjects = HomeSequenceOrder.resolveAfterUnlock(
      saved: .value(["a/p1", "b/p1", "b/p2", "c/p1"]), current: [], edited: false, removedHostIds: ["b"],
      matchPrefix: true)
    #expect(removedProjects == (["a/p1", "c/p1"], true, false))

    let both = HomeSequenceOrder.resolveAfterUnlock(
      saved: .value(["a", "b", "c"]), current: ["c", "a"], edited: true, removedHostIds: ["b"], matchPrefix: false)
    #expect(both == (["c", "a"], true, false))
  }

  @Test func guardsUsageSnapshotAgainstOverwritingLockedFile() throws {
    defer { try? FileManager.default.removeItem(at: folder) }
    let file = AppGroupFile<UsageSnapshot>(url: folder.appending(path: "usage.json"), protection: [])

    #expect(UsageSnapshot.readForUpdate(file) == (nil, false))

    let limit = PlanLimit(
      window: "five_hour", label: "5-hour", usedPercent: 40, resetsAt: 1_000_000, state: .ok, observedAt: 1_000)
    var saved = UsageSnapshot(
      accounts: [
        UsageSnapshot.Account(
          hostId: "host-1", agentId: "codex", agentName: "Codex", account: "dev@example.com", limit: limit)
      ],
      todayTokens: 123_456)
    saved.spend = UsageSnapshot.Spend(
      days: [[100]], agents: ["Codex"], today: 123_456, todayCost: 1.5, month: 900_000, monthCost: 9.0, day: 1_000)
    try file.write(saved)

    try lock(file.url)
    #expect(UsageSnapshot.readForUpdate(file) == (nil, true))

    try lock(file.url, false)
    let unlocked = UsageSnapshot.readForUpdate(file)
    #expect(unlocked.locked == false)
    let previous = try #require(unlocked.snapshot)
    var merged = UsageSnapshot(hosts: [(id: "host-1", agents: nil)], previous: previous)
    merged.spend = previous.spend
    #expect(merged.accounts == saved.accounts)
    #expect(merged.todayTokens == 123_456)
    #expect(merged.spend == saved.spend)

    try Data("not-json".utf8).write(to: file.url)
    #expect(UsageSnapshot.readForUpdate(file) == (nil, false))
  }
}
