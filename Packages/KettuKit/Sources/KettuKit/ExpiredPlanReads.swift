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
