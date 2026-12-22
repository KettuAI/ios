import KettuKit
import SwiftUI

// A computer's connection, system and waiting update in words, as its pages and rows say them.

extension HostModel {
  /// Still trying to reach the host, which is not drawn as offline yet.
  var isConnecting: Bool {
    switch state {
    case .connecting, .reconnecting: true
    default: false
    }
  }

  /// "Online" in green, "Offline", or what the connection is doing.
  var stateText: Text {
    if state.isConnected { return Text("Online").foregroundStyle(Palette.online) }
    if isConnecting || closing != nil { return Text(verbatim: statusLabel) }
    return Text("Offline")
  }

  /// How this device reaches the host now, for a row's end; never exposes official relay hostnames.
  var route: (icon: ImageResource, name: Text)? {
    switch reach {
    case .direct: return (.swap, Text("Local network"))
    case .relay(_, _, _, true):
      return (.relay, Text("Own relay"))
    case .relay(let origin, let region, let regionNames, false):
      if let label = officialRelayRegionLabel(for: origin, region: region, regionNames: regionNames) {
        return (.relay, Text("Official relay · \(label)"))
      }
      return (.relay, Text("Official relay"))
    default: return nil
    }
  }

  /// "macOS 27 · Kettu 0.1.15".
  var systemLine: String? {
    let version = adminIfCreated?.details?.version ?? info.version
    let parts = [info.system, version.map { "Kettu \($0)" }].compactMap { $0 }
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
  }

  /// The list's connection line: "Local network", "Official relay · Shanghai", "Own relay · Dual relay",
  /// "Offline · yesterday, 18:20", or what the connection is doing.
  func listConnection(at now: Date) -> String {
    if !state.isConnected && isRestartingForUpdate {
      return String(localized: "Restarting to install update…")
    }
    switch signal {
    case .online:
      let base: String
      if case .direct? = reach {
        base = String(localized: "Local network")
      } else {
        base = homeConnection
      }
      if isDualRelay {
        return "\(base) · \(String(localized: "Dual relay"))"
      }
      return base
    case .offline:
      let since: Date? = if case .hostOffline(let date?) = state { date } else { cachedAt }
      guard let since else { return String(localized: "Offline") }
      return String(localized: "Offline · \(Self.seen(since))")
    default:
      return [signal.name, signalDetail(at: now)].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }
  }

  /// Kettu's own update waits on the computer, as its owner's Updates page shows it.
  var updateReady: Bool {
    guard let updates = adminIfCreated?.updates else { return false }
    switch updates.state {
    case .ready(let version, _): return updates.dismissed != version
    default: return false
    }
  }

  /// What Kettu's own update is doing or waits for, as a row's badge.
  var updateBadge: (title: LocalizedStringKey, tone: Tone)? {
    guard let admin = adminIfCreated else { return nil }
    if admin.isRestartingForUpdate {
      return ("Restarting…", .blue)
    }
    guard let updates = admin.updates else { return nil }
    switch updates.effectivePhase {
    case .awaitingHostConfirmation:
      return ("Confirm on computer", .fox)
    case .awaitingConfirmation:
      return ("Confirm update", .fox)
    case .waitingForIdle:
      return ("Waiting to restart", .blue)
    case .downloading:
      return ("Downloading", .blue)
    case .accepted, .moving:
      return ("Updating…", .blue)
    case .ready:
      return updateReady ? ("Update ready", .blue) : nil
    default:
      return updateReady ? ("Update ready", .blue) : nil
    }
  }

  /// "6:12 PM" today, "yesterday, 6:12 PM", else the date.
  static func seen(_ date: Date) -> String {
    let time = date.formatted(date: .omitted, time: .shortened)
    if Calendar.current.isDateInToday(date) { return time }
    if Calendar.current.isDateInYesterday(date) { return String(localized: "yesterday, \(time)") }
    return date.formatted(.dateTime.month(.abbreviated).day())
  }
}

extension HostModel {
  /// Kettu's own update and the harnesses' updates on offer.
  var pendingUpdates: Int {
    let kettu: Int =
      if let updates = adminIfCreated?.updates {
        switch updates.effectivePhase {
        case .awaitingConfirmation, .awaitingHostConfirmation, .waitingForIdle: 1
        default:
          switch updates.state {
          case .ready(let version, _) where updates.dismissed != version: 1
          case .available(let version, _, _) where updates.dismissed != version: 1
          default: 0
          }
        }
      } else {
        0
      }
    return kettu + harnessStatuses.count { HarnessOffer($0) != nil }
  }
}
