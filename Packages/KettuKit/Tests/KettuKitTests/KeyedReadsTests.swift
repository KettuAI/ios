import Testing

@testable import KettuKit

/// One who waits for a read must find it gone once it ended, also when it did not bring what they
/// need: they ask again in a loop on the main actor, which a finished read still listed would freeze.
@MainActor
@Suite struct KeyedReadsTests {
  /// Lets a read end when the test says so.
  @MainActor
  private final class Gate {
    private var waiting: CheckedContinuation<Void, Never>?
    var isReached: Bool { waiting != nil }
    func pass() async { await withCheckedContinuation { waiting = $0 } }
    func open() { waiting?.resume() }
  }

  @Test func aReadIsGoneForEveryoneWhoWaitedForIt() async {
    let reads = KeyedReads()
    let gate = Gate()
    let first = Task { await reads.run("s") { await gate.pass() } }
    while !gate.isReached { await Task.yield() }
    #expect(reads.isReading("s"))

    // As a card does whose session changed since the read under way began, or whose read failed.
    let waiters = (0..<3).map { _ in
      Task {
        var waits = 0
        while reads.isReading("s"), waits < 100 {
          waits += 1
          await reads.wait(for: "s")
        }
        return waits
      }
    }
    for _ in 0..<10 { await Task.yield() }
    gate.open()
    for waiter in waiters { #expect(await waiter.value == 1) }
    await first.value
    #expect(!reads.isReading("s"))
  }

  @Test func anotherReadOfTheSameKeyWaitsInsteadOfReading() async {
    let reads = KeyedReads()
    let gate = Gate()
    var count = 0
    let first = Task {
      await reads.run("s") {
        count += 1
        await gate.pass()
      }
    }
    while !gate.isReached { await Task.yield() }
    let second = Task { await reads.run("s") { count += 1 } }
    for _ in 0..<10 { await Task.yield() }
    gate.open()
    await first.value
    await second.value
    #expect(count == 1)
    #expect(await reads.wait(for: "s") == false)
    await reads.run("s") { count += 1 }
    #expect(count == 2)
  }

  @Test func aCancelledCallerLeavesTheReadToTheOthers() async {
    let reads = KeyedReads()
    let gate = Gate()
    var finished = false
    let first = Task {
      await reads.run("s") {
        await gate.pass()
        finished = !Task.isCancelled
      }
    }
    while !gate.isReached { await Task.yield() }
    first.cancel()
    gate.open()
    await reads.wait(for: "s")
    #expect(finished)
  }
}
