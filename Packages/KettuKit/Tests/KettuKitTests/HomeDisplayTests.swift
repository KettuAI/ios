import Foundation
import Testing

@testable import KettuKit

@Suite("HomeDisplay ordering and sorting")
struct HomeDisplayTests {
  @Test("HomeSequenceOrder preserves saved order and appends unseen items in original order")
  func orderedAppendsUnseen() {
    let items = ["h1", "h2", "h3", "h4"]
    let ordered = HomeSequenceOrder.ordered(items, savedOrder: ["h3", "h1", "deleted"], id: { $0 })
    #expect(ordered == ["h3", "h1", "h2", "h4"])
  }

  @Test("HomeSequenceOrder move reorders visible items without losing hidden slots")
  func movePreservesHiddenSlots() {
    let saved = ["otherAccount", "mason", "friendMac", "buildBox"]
    let shown = ["mason", "friendMac", "buildBox"]
    // 将 buildBox（index 2）移动到首位（destination 0）
    let next = HomeSequenceOrder.move(from: IndexSet(integer: 2), to: 0, shownIds: shown, savedOrder: saved)
    #expect(next == ["otherAccount", "buildBox", "mason", "friendMac"])
  }

  @Test("HomeSequenceOrder move downwards handles destination offset properly")
  func moveDownwards() {
    let shown = ["a", "b", "c", "d"]
    // SwiftUI List 将 index 0 拖到 index 2 之后时，toOffset 为 3
    let next = HomeSequenceOrder.move(from: IndexSet(integer: 0), to: 3, shownIds: shown, savedOrder: shown)
    #expect(next == ["b", "c", "a", "d"])
  }

  @Test("HomeSequenceOrder seed captures visible order while preserving hidden entries")
  func seedCapturesVisualOrder() {
    let saved = ["hiddenHost/p1", "mason/a", "mason/b"]
    let shown = ["mason/b", "friend/x", "mason/a"]
    let seeded = HomeSequenceOrder.seed(shownIds: shown, savedOrder: saved)
    #expect(seeded == ["hiddenHost/p1", "mason/b", "friend/x", "mason/a"])
  }

  @Test("HomeProjectSorter sorts by custom, recent, and name accurately")
  func sortProjectsAllModes() {
    let samples = [
      HomeSortableProject(id: "m/kettu", isNoProject: false, name: "KettuAI", updatedAt: 500),
      HomeSortableProject(id: "m/:none", isNoProject: true, name: "No project", updatedAt: 200),
      HomeSortableProject(id: "m/alpha", isNoProject: false, name: "alpha", updatedAt: 100),
    ]

    let groupedCustom = HomeProjectSorter.sortProjects(
      samples, by: .custom, keepNoProjectFirstInCustom: true, descriptor: { $0 }
    )
    #expect(groupedCustom.map(\.id) == ["m/:none", "m/kettu", "m/alpha"])

    let flatCustom = HomeProjectSorter.sortProjects(
      samples, by: .custom, keepNoProjectFirstInCustom: false, descriptor: { $0 }
    )
    #expect(flatCustom.map(\.id) == ["m/kettu", "m/:none", "m/alpha"])

    let recent = HomeProjectSorter.sortProjects(
      samples, by: .recent, keepNoProjectFirstInCustom: true, descriptor: { $0 }
    )
    #expect(recent.map(\.id) == ["m/kettu", "m/:none", "m/alpha"])

    let byName = HomeProjectSorter.sortProjects(
      samples, by: .name, keepNoProjectFirstInCustom: true, descriptor: { $0 }
    )
    #expect(byName.map(\.id) == ["m/:none", "m/alpha", "m/kettu"])
  }

  @Test("HomeProjectSorter sorts hosts by custom, recent activity, and name")
  func sortHostsAllModes() {
    struct StubHost {
      let id: String
      let name: String
      let latest: Double
    }
    let hosts = [
      StubHost(id: "1", name: "Mason", latest: 100),
      StubHost(id: "2", name: "build-box", latest: 900),
      StubHost(id: "3", name: "friendMac", latest: 400),
    ]

    let custom = HomeProjectSorter.sortHosts(hosts, by: .custom, name: \.name, latestActivity: \.latest)
    #expect(custom.map(\.id) == ["1", "2", "3"])

    let recent = HomeProjectSorter.sortHosts(hosts, by: .recent, name: \.name, latestActivity: \.latest)
    #expect(recent.map(\.id) == ["2", "3", "1"])

    let byName = HomeProjectSorter.sortHosts(hosts, by: .name, name: \.name, latestActivity: \.latest)
    #expect(byName.map(\.id) == ["2", "3", "1"])
  }
}
