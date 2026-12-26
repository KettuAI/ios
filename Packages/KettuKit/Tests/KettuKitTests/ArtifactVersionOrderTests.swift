import KettuKit
import Testing

@Suite("ArtifactVersionOrder")
struct ArtifactVersionOrderTests {
  @Test("Only the latest read token stays current")
  func latestReadWins() {
    var order = ArtifactVersionOrder()
    let first = order.beginRead()
    #expect(order.isCurrent(first))

    let second = order.beginRead()
    #expect(!order.isCurrent(first))
    #expect(order.isCurrent(second))

    let headUpdate = order.beginRead()
    #expect(!order.isCurrent(first))
    #expect(!order.isCurrent(second))
    #expect(order.isCurrent(headUpdate))
  }

  @Test("Earlier version follows what is shown when a version is picked and clears on failure")
  func earlierShownRules() {
    #expect(ArtifactVersionOrder.earlierShown(picked: 2, shown: 2, head: 3, failed: false) == 2)
    // Following latest (picked == nil) while head advances before the new version loads.
    #expect(ArtifactVersionOrder.earlierShown(picked: nil, shown: 4, head: 5, failed: false) == nil)
    // Returning to latest (picked == nil) while an earlier version is still on screen.
    #expect(ArtifactVersionOrder.earlierShown(picked: nil, shown: 2, head: 3, failed: false) == nil)
    // Picking an earlier version that has not finished loading yet keeps showing what is on screen.
    #expect(ArtifactVersionOrder.earlierShown(picked: 1, shown: 2, head: 3, failed: false) == 2)
    #expect(ArtifactVersionOrder.earlierShown(picked: 3, shown: 3, head: 3, failed: false) == nil)
    #expect(ArtifactVersionOrder.earlierShown(picked: 4, shown: 4, head: 3, failed: false) == nil)
    #expect(ArtifactVersionOrder.earlierShown(picked: 2, shown: nil, head: 3, failed: false) == nil)
    #expect(ArtifactVersionOrder.earlierShown(picked: 2, shown: 2, head: nil, failed: false) == nil)
    #expect(ArtifactVersionOrder.earlierShown(picked: 2, shown: 2, head: 3, failed: true) == nil)
  }

  @Test("Restore requires picked and shown to match without failure")
  func restorableVersionRules() {
    #expect(ArtifactVersionOrder.restorableVersion(picked: 2, shown: 2, head: 3, failed: false) == 2)
    // Switching from v2 to v1 while v1 is still loading.
    #expect(ArtifactVersionOrder.restorableVersion(picked: 1, shown: 2, head: 3, failed: false) == nil)
    // Switching from latest (v3) to v1 while v1 is still loading.
    #expect(ArtifactVersionOrder.restorableVersion(picked: 1, shown: 3, head: 3, failed: false) == nil)
    // Returning to latest (picked == nil) while v2 is still on screen.
    #expect(ArtifactVersionOrder.restorableVersion(picked: nil, shown: 2, head: 3, failed: false) == nil)
    // Load failed after selecting v1 (whether shown is stale or empty).
    #expect(ArtifactVersionOrder.restorableVersion(picked: 1, shown: 2, head: 3, failed: true) == nil)
    #expect(ArtifactVersionOrder.restorableVersion(picked: 1, shown: 1, head: 3, failed: true) == nil)
    #expect(ArtifactVersionOrder.restorableVersion(picked: 1, shown: nil, head: 3, failed: true) == nil)
    // No head yet or already on head.
    #expect(ArtifactVersionOrder.restorableVersion(picked: 3, shown: 3, head: 3, failed: false) == nil)
    #expect(ArtifactVersionOrder.restorableVersion(picked: 2, shown: 2, head: nil, failed: false) == nil)
  }
}
