import KettuKit
import Observation
import SwiftUI

/// Live Swarm state for a session (either as Coordinator or as a Worker member following its
/// Coordinator's snapshot), shared across `SwarmLiveDock`, `SessionWorkbenchView`, and `SwarmPanelView`.
@Observable
@MainActor
final class SwarmSessionModel {
  let host: HostModel
  let sessionId: String
  private(set) var snapshot: SwarmSnapshot?
  private(set) var memberInfo: SwarmMemberInfo?
  private(set) var coordinatorSessionId: String?
  private(set) var loaded = false
  private(set) var error: String?
  /// Highest post `seq` already seen on the Board, for the `New messages` divider.
  var seenPostSeq: Int = 0

  @ObservationIgnored private var followers = 0
  @ObservationIgnored private var followTask: Task<Void, Never>?
  private static var cache: [String: SwarmSessionModel] = [:]

  static func of(_ session: SessionModel) -> SwarmSessionModel {
    let key = "\(session.host.id)\n\(session.id)"
    if let existing = cache[key], existing.host === session.host {
      return existing
    }
    let model = SwarmSessionModel(host: session.host, sessionId: session.id)
    cache[key] = model
    return model
  }

  private init(host: HostModel, sessionId: String) {
    self.host = host
    self.sessionId = sessionId
  }

  var hasSwarm: Bool { snapshot != nil || memberInfo != nil }
  var badge: SwarmBadgeSummary? { snapshot?.badgeSummary() }

  func reload() async {
    guard host.state.isConnected else { return }
    do {
      let state = try await host.client.sessionSwarmState(sessionId)
      apply(state)
      error = nil
    } catch {
      if !loaded { self.error = host.words(for: error) }
    }
    loaded = true
  }

  private func apply(_ state: SessionSwarmState) {
    if let next = state.snapshot {
      if seenPostSeq == 0, let maxSeq = next.latestPost?.seq {
        // Leave the newest 1-2 posts below `New messages` only once new posts arrive later.
        seenPostSeq = maxSeq
      }
      snapshot = next
    }
    memberInfo = state.memberInfo
    coordinatorSessionId = state.coordinatorSessionId
  }

  /// Subscribes to live `session.patch` events carrying Swarm updates while any Swarm view is shown.
  func follow() async {
    followers += 1
    if followTask == nil {
      followTask = Task { [weak self] in await self?.runFollow() }
    }
    while !Task.isCancelled {
      try? await Task.sleep(for: .seconds(3600))
    }
    followers -= 1
    if followers == 0 {
      followTask?.cancel()
      followTask = nil
    }
  }

  func markAllRead() {
    if let latest = snapshot?.latestPost?.seq {
      seenPostSeq = latest
    }
  }

  private func runFollow() async {
    let updates = host.updates()
    await reload()
    for await update in updates {
      switch update {
      case .connected, .foreground:
        await reload()
      case .event(let json):
        let watchId = coordinatorSessionId ?? sessionId
        if let updated = SwarmSnapshot.fromEvent(json, sessionId: watchId) {
          snapshot = updated
          loaded = true
        } else if watchId != sessionId, let updated = SwarmSnapshot.fromEvent(json, sessionId: sessionId) {
          snapshot = updated
          loaded = true
        }
      default:
        break
      }
    }
  }
}

extension SwarmMemberRole {
  var displayTitle: String {
    switch self {
    case .coordinator: String(localized: "Coordinator")
    case .worker: String(localized: "Worker")
    case .verifier: String(localized: "Verifier")
    case .monitor: String(localized: "Monitor")
    }
  }
}

extension SwarmWorkspaceMode {
  var displayTitle: String {
    switch self {
    case .inherit: String(localized: "Shared workspace")
    case .share: String(localized: "Shared copy")
    case .branch: String(localized: "Isolated clone")
    }
  }

  var shortLabel: String {
    switch self {
    case .inherit: String(localized: "shared")
    case .share: String(localized: "share")
    case .branch: String(localized: "clone")
    }
  }
}
