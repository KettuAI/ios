/// Tracks overlapping artifact version reads so only the newest request can change viewer state,
/// and keeps Restore bound to the version that is both selected and shown without error.
public struct ArtifactVersionOrder: Sendable {
  public private(set) var latestRead: UInt64 = 0

  public init() {}

  public mutating func beginRead() -> UInt64 {
    latestRead &+= 1
    return latestRead
  }

  public func isCurrent(_ token: UInt64) -> Bool {
    token == latestRead
  }

  /// The earlier version shown on screen, when an earlier version is picked, it loaded without
  /// error, and it is older than `head`.
  public static func earlierShown(picked: Int?, shown: Int?, head: Int?, failed: Bool) -> Int? {
    guard picked != nil, !failed, let shown, let head, shown < head else { return nil }
    return shown
  }

  /// The version that Restore may write back: it must match both the latest selection and the
  /// version shown on screen, be older than `head`, and have no active load error.
  public static func restorableVersion(picked: Int?, shown: Int?, head: Int?, failed: Bool) -> Int? {
    guard let earlier = earlierShown(picked: picked, shown: shown, head: head, failed: failed), picked == earlier else {
      return nil
    }
    return earlier
  }
}
