import Foundation

/// Minimal per-session state relevant to sweeping stale delivered notifications.
/// Ignores title, `updatedAt`, running progress, and other streaming fields so frequent patches
/// never wake `NotificationsModel.keepTidy()`.
public struct NotificationTidyEntry: Equatable, Sendable {
  public var attention: SessionAttention
  public var permissionCount: Int

  public init(attention: SessionAttention, permissionCount: Int) {
    self.attention = attention
    self.permissionCount = permissionCount
  }

  public var isActive: Bool {
    attention != .none || permissionCount > 0
  }
}

/// Lightweight snapshot of one host's notification-relevant sessions (keyed by session id).
/// Archived sessions (including children under an archived parent) and sessions with `.none`
/// attention and zero pending permissions are omitted, so streaming updates leave the value equal.
public struct NotificationTidyState: Equatable, Sendable {
  public private(set) var entries: [String: NotificationTidyEntry]

  public init(_ entries: [String: NotificationTidyEntry] = [:]) {
    self.entries = entries.filter { $0.value.isActive }
  }

  public init(summaries: [String: SessionSummary], isArchived: (String) -> Bool) {
    var next: [String: NotificationTidyEntry] = [:]
    for (id, summary) in summaries where !isArchived(id) {
      let entry = NotificationTidyEntry(attention: summary.attention, permissionCount: summary.permissionCount)
      if entry.isActive { next[id] = entry }
    }
    self.entries = next
  }

  /// Updates only `touched` session ids unless `whole` is true (e.g. a parent's `archivedAt`
  /// changed or sessions were added/removed), returning whether the snapshot changed.
  @discardableResult
  public mutating func update(
    summaries: [String: SessionSummary],
    touched: Set<String>,
    whole: Bool,
    isArchived: (String) -> Bool
  ) -> Bool {
    if whole {
      let next = Self(summaries: summaries, isArchived: isArchived)
      guard next != self else { return false }
      self = next
      return true
    }
    var changed = false
    for id in touched {
      let nextValue: NotificationTidyEntry?
      if let summary = summaries[id], !isArchived(id) {
        let entry = NotificationTidyEntry(attention: summary.attention, permissionCount: summary.permissionCount)
        nextValue = entry.isActive ? entry : nil
      } else {
        nextValue = nil
      }
      if entries[id] != nextValue {
        entries[id] = nextValue
        changed = true
      }
    }
    return changed
  }

  /// Whether a delivered notification for `sessionId` still applies on a live host.
  /// Non-session kinds (routines, plan limits, device notices) are always kept.
  public func applies(sessionId: String, kind: PushNotice.Kind) -> Bool {
    switch kind {
    case .permission: (entries[sessionId]?.permissionCount ?? 0) > 0
    case .turnEnded: entries[sessionId]?.attention == .unread
    case .error: entries[sessionId]?.attention == .error
    case .routineEnded, .routinePaused, .planLimit, .deviceRequest, .deviceJoined: true
    }
  }
}
