import Foundation
import Synchronization
import Testing

@testable import KettuKit

@Suite struct AccountAvatarCacheTests {
  private final class FakeClock: Sendable {
    private let current = Mutex(Date(timeIntervalSince1970: 1_700_000_000))
    var now: Date { current.withLock { $0 } }
    func advance(_ seconds: TimeInterval) { current.withLock { $0 = $0.addingTimeInterval(seconds) } }
  }

  private func makeTempFolder() -> URL {
    let dir = FileManager.default.temporaryDirectory
      .appending(path: "kettu-avatar-test-\(UUID().uuidString)", directoryHint: .isDirectory)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
  }

  @Test func persistsLastImageForColdStartAndReplacesWhenContentChanges() async {
    let folder = makeTempFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    let url = URL(string: "https://www.kettu.test/api/v1/avatars/a.png")!
    let first = Data([1, 2, 3])
    let second = Data([9, 8, 7])
    let payload = Mutex<Data?>(first)

    let cache1 = AccountAvatarCache(folder: folder, fetch: { _ in payload.withLock { $0 } })
    await cache1.syncAccount(accountId: "acc-1", avatarURL: url)
    #expect(await cache1.load(url) == first)
    #expect(AccountAvatarCache.readDisk(folder: folder, accountId: "acc-1", url: url) == first)
    #expect(AccountAvatarCache.readDisk(folder: folder, accountId: "acc-2", url: url) == nil)

    // Offline cold start serves the persisted picture immediately and keeps it after failure.
    payload.withLock { $0 = nil }
    let cache2 = AccountAvatarCache(folder: folder, fetch: { _ in payload.withLock { $0 } })
    await cache2.syncAccount(accountId: "acc-1", avatarURL: url)
    #expect(await cache2.cached(for: url) == first)
    #expect(await cache2.load(url) == first)

    // Same URL with updated bytes replaces memory and disk.
    await cache2.resetRetries()
    let clock = FakeClock()
    let cache3 = AccountAvatarCache(folder: folder, now: { clock.now }, fetch: { _ in second })
    await cache3.syncAccount(accountId: "acc-1", avatarURL: url)
    #expect(await cache3.cached(for: url) == first)
    #expect(await cache3.load(url) == second)
    #expect(AccountAvatarCache.readDisk(folder: folder, accountId: "acc-1", url: url) == second)
  }

  @Test func retriesOnFixedScheduleThenStopsAndRespectsMinInterval() async {
    let clock = FakeClock()
    let calls = Mutex(0)
    let result = Mutex<Data?>(nil)
    let url = URL(string: "https://www.kettu.test/api/v1/avatars/a.png")!
    let cache = AccountAvatarCache(
      folder: nil,
      now: { clock.now },
      fetch: { _ in
        calls.withLock { $0 += 1 }
        return result.withLock { $0 }
      })
    await cache.syncAccount(accountId: "acc-1", avatarURL: url)

    // Attempt 1 fails -> wait 5s.
    #expect(await cache.load(url) == nil)
    #expect(calls.withLock { $0 } == 1)
    #expect(await cache.nextRetryDelay() == 5)
    clock.advance(4)
    #expect(await cache.load(url) == nil)
    #expect(calls.withLock { $0 } == 1)

    // Attempt 2 fails -> wait 30s.
    clock.advance(1)
    #expect(await cache.load(url) == nil)
    #expect(calls.withLock { $0 } == 2)
    #expect(await cache.nextRetryDelay() == 30)

    // Attempt 3 fails -> wait 120s.
    clock.advance(30)
    #expect(await cache.load(url) == nil)
    #expect(calls.withLock { $0 } == 3)
    #expect(await cache.nextRetryDelay() == 120)

    // Attempt 4 fails -> stops retrying until resetRetries().
    clock.advance(120)
    #expect(await cache.load(url) == nil)
    #expect(calls.withLock { $0 } == 4)
    #expect(await cache.nextRetryDelay() == nil)
    clock.advance(600)
    #expect(await cache.load(url) == nil)
    #expect(calls.withLock { $0 } == 4)

    // Resetting retries obeys minAttemptInterval and recovers once server returns data.
    result.withLock { $0 = Data([7]) }
    await cache.resetRetries()
    #expect(await cache.load(url) == Data([7]))
    #expect(calls.withLock { $0 } == 5)

    // Immediate back-to-back attempt is throttled by minAttemptInterval (2s).
    #expect(await cache.load(url) == Data([7]))
    #expect(calls.withLock { $0 } == 5)
  }

  @Test func clearsOnURLChangeAccountSwitchAndSignOut() async {
    let folder = makeTempFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    let clears = Mutex(0)
    let urlA = URL(string: "https://www.kettu.test/api/v1/avatars/a.png")!
    let urlB = URL(string: "https://www.kettu.test/api/v1/avatars/b.png")!
    let cache = AccountAvatarCache(
      folder: folder,
      onClear: { clears.withLock { $0 += 1 } },
      fetch: { req in req.url == urlA ? Data([1]) : Data([2]) })

    await cache.syncAccount(accountId: "acc-1", avatarURL: urlA)
    #expect(await cache.load(urlA) == Data([1]))
    #expect(AccountAvatarCache.readDisk(folder: folder, accountId: "acc-1", url: urlA) == Data([1]))

    // URL change drops old image from memory and disk.
    await cache.syncAccount(accountId: "acc-1", avatarURL: urlB)
    #expect(await cache.cached(for: urlA) == nil)
    #expect(AccountAvatarCache.readDisk(folder: folder, accountId: "acc-1", url: urlA) == nil)
    #expect(await cache.load(urlB) == Data([2]))

    // Account switch clears memory, disk, and calls onClear.
    let beforeSwitch = clears.withLock { $0 }
    await cache.syncAccount(accountId: "acc-2", avatarURL: nil)
    #expect(await cache.cached(for: urlB) == nil)
    #expect(AccountAvatarCache.readDisk(folder: folder, accountId: "acc-1", url: urlB) == nil)
    #expect(clears.withLock { $0 } == beforeSwitch + 1)

    // Sign out clears again.
    await cache.syncAccount(accountId: "acc-2", avatarURL: urlA)
    #expect(await cache.load(urlA) == Data([1]))
    let beforeSignOut = clears.withLock { $0 }
    await cache.syncAccount(accountId: nil, avatarURL: nil)
    #expect(await cache.cached(for: urlA) == nil)
    #expect(AccountAvatarCache.readDisk(folder: folder, accountId: "acc-2", url: urlA) == nil)
    #expect(clears.withLock { $0 } == beforeSignOut + 1)

    // Cold launch while signed out removes any leftover disk files from a prior launch.
    try? Data([9]).write(to: folder.appending(path: "avatar.bin"), options: .atomic)
    try? Data(#"{"accountId":"acc-1","url":"\#(urlA.absoluteString)"}"#.utf8)
      .write(to: folder.appending(path: "avatar.json"), options: .atomic)
    let coldSignedOut = AccountAvatarCache(folder: folder, fetch: { _ in nil })
    await coldSignedOut.syncAccount(accountId: nil, avatarURL: nil)
    #expect(AccountAvatarCache.readDisk(folder: folder, accountId: "acc-1", url: urlA) == nil)
  }

  @Test func dropsLateInFlightDownloadAfterAccountSwitch() async {
    let folder = makeTempFolder()
    defer { try? FileManager.default.removeItem(at: folder) }
    let started = AsyncStream<Void>.makeStream()
    let release = AsyncStream<Void>.makeStream()
    let url = URL(string: "https://www.kettu.test/api/v1/avatars/a.png")!
    let cache = AccountAvatarCache(
      folder: folder,
      fetch: { _ in
        started.continuation.yield()
        for await _ in release.stream { break }
        return Data([4, 5, 6])
      })

    await cache.syncAccount(accountId: "acc-1", avatarURL: url)
    let task = Task { await cache.load(url) }
    for await _ in started.stream { break }
    await cache.syncAccount(accountId: "acc-2", avatarURL: nil)
    release.continuation.yield()
    release.continuation.finish()

    #expect(await task.value == nil)
    #expect(await cache.cached(for: url) == nil)
    #expect(AccountAvatarCache.readDisk(folder: folder, accountId: "acc-1", url: url) == nil)
  }
}
