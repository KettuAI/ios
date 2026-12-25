/// Which accounts to read again because a window's reset has passed since it was last read. Each
/// reset is asked once, as on the desktop: a computer that still answers with the old figures is not
/// asked again every time the page's clock moves.
public struct ExpiredPlanReads: Sendable {
  /// A card with a window that reset after its reading.
  public struct Card: Hashable, Sendable {
    public let key: String
    /// The expired windows and their reset times.
    public let windows: String
    /// One of its computers is connected.
    public let reachable: Bool

    /// Nil when nothing of `limits` has expired. A window without a share has no row to go stale.
    public init?(key: String, limits: [PlanLimit], reachable: Bool, now: Double) {
      let expired = limits.compactMap { limit -> String? in
        guard limit.usedPercent != nil, let resetsAt = limit.resetsAt, resetsAt <= now, limit.observedAt < resetsAt
        else { return nil }
        return "\(limit.window)@\(resetsAt)"
      }
      guard !expired.isEmpty else { return nil }
      self.key = key
      windows = expired.joined(separator: ",")
      self.reachable = reachable
    }
  }

  private var asked: [String: String] = [:]

  public init() {}

  /// The keys to read now, of all the cards that have expired windows. A card out of reach waits
  /// until it can be asked; one that is read again is forgotten.
  public mutating func due(_ cards: [Card]) -> Set<String> {
    asked = asked.filter { key, _ in cards.contains { $0.key == key } }
    var due: Set<String> = []
    for card in cards where card.reachable && asked[card.key] != card.windows {
      asked[card.key] = card.windows
      due.insert(card.key)
    }
    return due
  }
}

/// Tracks overlapping quiet and visible plan-limit reads per account key so a quiet cooldown
/// answer cannot clear an active forced refresh's progress state early.
public struct PlanLimitReadTracker: Sendable {
  public enum State: Equatable, Sendable { case reading, failed }

  private struct Entry: Sendable {
    var quiet = 0
    var visible = 0
  }

  private var inFlight: [String: Entry] = [:]
  public private(set) var states: [String: State] = [:]

  public init() {}

  public func isAsking(_ key: String) -> Bool {
    guard let entry = inFlight[key] else { return false }
    return entry.quiet + entry.visible > 0
  }

  /// Marks eligible keys as started and returns the keys that should be requested. Non-forced
  /// reads skip keys already in flight; visible reads mark their keys `.reading`.
  public mutating func start(_ keys: [String], force: Bool, quiet: Bool) -> [String] {
    var started: [String] = []
    for key in keys {
      if !force, isAsking(key) { continue }
      var entry = inFlight[key] ?? Entry()
      if quiet { entry.quiet += 1 } else { entry.visible += 1 }
      inFlight[key] = entry
      if !quiet { states[key] = .reading }
      started.append(key)
    }
    return started
  }

  /// Records completion of one started read for `key`. A quiet read never clears `.reading` while
  /// a visible read is still in flight.
  public mutating func finish(_ key: String, ok: Bool, quiet: Bool, cancelled: Bool) {
    var entry = inFlight[key] ?? Entry()
    if quiet {
      entry.quiet = max(0, entry.quiet - 1)
    } else {
      entry.visible = max(0, entry.visible - 1)
    }
    if entry.quiet == 0 && entry.visible == 0 {
      inFlight.removeValue(forKey: key)
    } else {
      inFlight[key] = entry
    }
    if entry.visible > 0 { return }
    if quiet {
      if ok { states[key] = nil }
    } else {
      states[key] = ok || cancelled ? nil : .failed
    }
  }
}
