import KettuKit
import Observation
import SwiftUI

/// The requests waiting for the user on every paired computer, whatever the computer scope: what
/// the bar over the tab bar and its sheet show, and what Home counts. Kept once for the whole app,
/// so every tab root reads the same ones.
@Observable
final class RequestStore {
  /// What each waiting session asks, read from its host.
  let asks = PendingAsks()
  /// What the tasks that wait for the user wait for.
  let views = TaskViews()
  /// The sheet that answers them is open.
  var sheet = false

  /// Every request, newest first: below Home's parents that need the user, and the Bots' work
  /// sessions that wait. One just answered here is left out until its session is read again.
  func items(on hosts: [HostModel]) -> [NeedItem] {
    all(on: hosts).filter { item in
      guard case .session(let summary) = item.kind else { return true }
      return !asks.answeredHere(item.host, summary.id)
    }
  }

  private func all(on hosts: [HostModel]) -> [NeedItem] {
    let needsYou = hosts.flatMap(\.homeGroups.needsYou)
    let botWaiting = hosts.flatMap { host in host.waitingBotWorkSessions.map { (host: host, summary: $0) } }
    return NeedItem.items(needsYou, botWaiting: botWaiting, asks: asks)
  }

  /// The view of the task a request waits on.
  func view(_ item: NeedItem) -> TaskView? {
    if case .task(let task) = item.kind { return views.view(item.host, task.id) }
    return nil
  }

  /// The sessions whose requests are read, answered ones too, so they come back once the host says
  /// they still wait.
  func sources(on hosts: [HostModel]) -> [AskSource] {
    all(on: hosts).compactMap { item in
      guard case .session(let summary) = item.kind else { return nil }
      return AskSource(host: item.host, sessionId: summary.id, changedAt: summary.updatedAt)
    }
  }

  /// The tasks that wait for the user, whose views say what for.
  func tasks(on hosts: [HostModel]) -> [HomeNode] {
    hosts.flatMap(\.homeGroups.needsYou).filter { $0.isTask && $0.ownWaits }
  }
}

extension AppModel {
  /// A tab's root is in front, with no page pushed over it, where the request bar shows.
  var tabRootInFront: Bool {
    if regular { return selection == nil && (paths[.sessions]?.isEmpty ?? true) }
    return paths[section]?.isEmpty ?? true
  }
}

/// Reads the waiting requests while the bar or its sheet is on screen, and lets them be while a
/// session or another page is in front, so they do not hold up what was opened.
struct RequestReads: ViewModifier {
  @Environment(AppModel.self) private var app
  @Environment(\.scenePhase) private var phase

  func body(content: Content) -> some View {
    let store = app.requests
    let reading = phase == .active && (app.tabRootInFront || store.sheet)
    let sources = reading ? store.sources(on: app.hosts) : []
    let tasks = reading ? store.tasks(on: app.hosts) : []
    content
      .task(id: reading ? store.asks.key(sources) : nil) {
        if reading { await store.asks.refresh(sources) }
      }
      .task(id: reading ? store.views.key(tasks) : nil) {
        if reading { await store.views.refresh(tasks) }
      }
  }
}
