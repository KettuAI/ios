/// The reads under way, at most one for each key, which others can wait for instead of reading the
/// same again.
///
/// A read takes itself off the list as the last thing it does, before anyone who waits for it wakes.
/// Were it left to the caller that started it, one who waited could wake first, still find the
/// finished read listed and wait for it again. Waiting for a finished task returns at once without
/// letting go of the main actor, so that loop would never end and freeze the app.
@MainActor
public final class KeyedReads {
  private var underWay: [String: Task<Void, Never>] = [:]

  public nonisolated init() {}

  public func isReading(_ key: String) -> Bool { underWay[key] != nil }

  /// Waits for the read of `key` to end; false at once when none is under way. Once it returns, that
  /// read is no longer listed.
  @discardableResult
  public func wait(for key: String) async -> Bool {
    guard let read = underWay[key] else { return false }
    await read.value
    return true
  }

  /// Reads `key` and returns when done, or waits for the read of it under way. The read goes on when
  /// the caller is cancelled, as others may wait for it.
  public func run(_ key: String, _ read: @escaping @MainActor () async -> Void) async {
    if await wait(for: key) { return }
    let task = Task {
      defer { underWay[key] = nil }
      await read()
    }
    underWay[key] = task
    await task.value
  }
}
