import KettuKit
import SwiftUI

/// Home, the Sessions tab's root, filtered by the chosen computer: the greeting and how things
/// stand, Needs you as one card that answers each request in place, a row of Bots, then a row per
/// project in the desktop sidebar's order: No project first, then each computer's projects in the
/// order it keeps, the computers in this iPhone's order. Every row keeps its place; what happens
/// in it changes only its marks and words. A project's sessions are on its own page.
struct HomeView: View {
  @Environment(AppModel.self) private var app
  @Environment(\.inSplitLayout) private var inSplitLayout
  @State private var asks = PendingAsks()
  @State private var runs = RunLines()
  @State private var views = TaskViews()
  /// Home's reads of waiting and running sessions stop while another page covers it, so they do
  /// not hold up the session opened from it.
  @State private var onScreen = false
  /// The request open on Needs you's card; the newest when nil.
  @State private var openNeed: String?
  /// What Home showed when another page covered it. Drawn from this until it is back, so the
  /// summaries of a session streaming in front do not draw Home again behind it.
  @State private var covered: Covered?
  /// The projects and Bots are being put in order.
  @State private var editing = false

  private struct Covered {
    let groups: HomeGroups
    let projects: [HomeProject]
    let empty: Bool
  }

  /// The computer the list is filtered to, while it is still paired.
  private var filtered: HostModel? { app.hostFilter.flatMap(app.host) }
  private var hosts: [HostModel] { filtered.map { [$0] } ?? app.hosts }
  /// Several computers are shown, so each row names its own.
  private var several: Bool { app.hosts.count > 1 && filtered == nil }

  /// Nothing on any computer: no session, project or Bot. Only once a host has answered: before
  /// that Home is still loading.
  private var isEmpty: Bool {
    if let covered { return covered.empty }
    return app.hosts.allSatisfy { host in
      host.homeTree.isEmpty && host.bots.isEmpty && host.waitingBotWorkSessions.isEmpty
        && !host.projects.contains { $0.archivedAt == nil }
    } && (app.hosts.isEmpty || app.hosts.contains(where: \.loaded))
  }

  /// While none of those shown is connected: the computers still being reached, else all of them.
  private var reaching: [HostModel] {
    guard !hosts.contains(where: { $0.state.isConnected }) else { return [] }
    let busy = hosts.filter { $0.signal.isBusy }
    return busy.isEmpty ? hosts : busy
  }

  var body: some View {
    let groups = covered?.groups ?? HomeGroups(merging: hosts.map(\.homeGroups))
    let nodes = groups.all
    let needsYou = groups.needsYou
    let projects = covered?.projects ?? HomeProject.rows(hosts)
    let botWaiting = hosts.flatMap { host in host.waitingBotWorkSessions.map { (host, $0) } }
    let items = NeedItem.items(needsYou, botWaiting: botWaiting, asks: asks)
    let empty = isEmpty
    List {
      Group {
        if !app.pairingRequests.dismissedCards.isEmpty {
          PendingPairingBanner()
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 4)
        }
        if inSplitLayout {
          HostFilterChips().padding(.horizontal, 20).padding(.top, 8)
        }
        HomeGreeting(
          line: greetingLine(nodes: nodes, needsYou: needsYou, botWaiting: botWaiting, running: groups.running),
          chosen: filtered
        )
        .padding(.bottom, 4)
        if let filtered, filtered.isOffline {
          offline(filtered)
        }
        if !items.isEmpty {
          SectionTitle("Needs you", count: items.count)
          NeedsYouCard(items: items, openId: $openNeed, asks: asks, views: views)
        }
        HomeBotsSection(hosts: hosts, editing: editing)
        if empty {
          HomeEmpty()
        } else {
          SectionTitle(text: Text("Projects"), count: projects.count { $0.project != nil }) {
            projectsMenu
          }
          if projects.isEmpty, let filtered {
            Text(
              filtered.state.isConnected
                ? "No projects on \(filtered.displayName) yet."
                : "\(filtered.displayName) is offline. Its projects show here once it is back."
            )
            .font(.subheadline)
            .foregroundStyle(.secondary)
            .padding(.horizontal, 20)
            .padding(.top, 4)
          }
        }
      }
      .plainRow()
      if !empty {
        if editing {
          orderRows(projects)
        } else {
          ForEach(projects) { item in
            HomeProjectRow(item: item, run: run(item), several: several)
              .equatable()
              .plainRow()
          }
        }
      }
    }
    // Allow compact rows without forcing a minimum list row height.
    .environment(\.defaultMinListRowHeight, 0)
    .environment(\.editMode, .constant(editing ? .active : .inactive))
    .plainList()
    .contentMargins(.bottom, 24, for: .scrollContent)
    .modifier(HomeBars())
    .onChange(of: app.hostFilter) { editing = false }
    .onAppear {
      onScreen = true
      covered = nil
    }
    .onDisappear {
      onScreen = false
      editing = false
      covered = Covered(groups: groups, projects: projects, empty: empty)
    }
    .task(id: onScreen ? asks.key(askSources(needsYou, botWaiting: botWaiting)) : nil) {
      if onScreen { await asks.refresh(askSources(needsYou, botWaiting: botWaiting)) }
    }
    .task(id: onScreen ? runs.key(followed(projects)) : nil) {
      if onScreen { await runs.follow(followed(projects)) }
    }
    .task(id: onScreen ? views.key(viewed(needsYou)) : nil) {
      if onScreen { await views.refresh(viewed(needsYou)) }
    }
    .task(id: onScreen ? missingSteps(nodes) : nil) {
      if onScreen { await loadSteps(nodes) }
    }
  }

  /// Running counts sessions at work now and not waiting for the user, who is counted once, under
  /// need you.
  private func greetingLine(
    nodes: [HomeNode], needsYou: [HomeNode], botWaiting: [HomeSession], running: [HomeNode]
  ) -> HomeGreeting.Line {
    if isEmpty { return .empty }
    if !reaching.isEmpty && filtered == nil { return .reaching(reaching) }
    let ready = nodes.count { OverviewRow.state($0) == .ready }
    let requestItems = NeedItem.items(needsYou, botWaiting: botWaiting, asks: asks)
    let requestAgents = needsYou.flatMap(\.requestAgents) + botWaiting.map(\.summary.agentId)
    return .status(
      requests: requestItems.count, requestAgents: requestAgents,
      running: running.count, runningAgents: running.flatMap(\.runningAgents), ready: ready, host: filtered)
  }

  /// The chosen computer is offline: what shows is what it last synced.
  private func offline(_ host: HostModel) -> some View {
    Banner(tone: .warn, icon: .wifiOff) {
      HStack(alignment: .firstTextBaseline, spacing: 10) {
        Text("Showing what it last synced. New sessions and requests appear once it’s back.")
          .frame(maxWidth: .infinity, alignment: .leading)
        Button("Retry") { host.retry() }
          .buttonStyle(.secondary(.small))
      }
    }
    .padding(.horizontal, 16)
    .padding(.top, 8)
  }

  // MARK: Projects

  /// The running turn a project's row names, when it names one session.
  private func run(_ item: HomeProject) -> RunLine? {
    item.runningSession.flatMap { runs.line(item.host, $0) }
  }

  /// The menu at Projects' title: putting the projects in order, and the archived sessions; Done
  /// in its place while they are being ordered.
  @ViewBuilder private var projectsMenu: some View {
    if editing {
      Button("Done") {
        withAnimation(.snappy) { editing = false }
      }
      .font(Typography.button)
      .foregroundStyle(Palette.control)
      .buttonStyle(.plain)
    } else {
      Menu {
        Button {
          withAnimation(.snappy) { editing = true }
        } label: {
          Label("Edit order", image: .sort)
        }
        if hosts.count == 1, let host = hosts.first {
          Button {
            app.open(.archivedSessions(host.id))
          } label: {
            Label("Archived sessions", image: .archive)
          }
        } else {
          Menu {
            ForEach(hosts) { host in
              Button {
                app.open(.archivedSessions(host.id))
              } label: {
                Label {
                  Text(verbatim: host.displayName)
                } icon: {
                  Image(host: host.info)
                }
              }
            }
          } label: {
            Label("Archived sessions", image: .archive)
          }
        }
      } label: {
        Image(icon: .more)
          .font(Typography.icon(17))
          .foregroundStyle(Palette.ink3)
          .frame(width: 36, height: 22)
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel("Project options")
    }
  }

  /// The projects while they are put in order: No project fixed first, then each computer's under
  /// its name, dragged only within it, as the desktop moves them. An offline computer's, or one on
  /// a version that keeps no order, stay where they are.
  @ViewBuilder private func orderRows(_ projects: [HomeProject]) -> some View {
    ForEach(projects.filter { $0.project == nil }) { item in
      HomeProjectEditRow(item: item).plainRow().moveDisabled(true)
    }
    ForEach(hosts) { host in
      let shown = projects.filter { $0.host === host && $0.project != nil }
      if !shown.isEmpty {
        let movable = host.state.isConnected && shown.allSatisfy { $0.project?.movable == true }
        // A section per computer keeps a drag within its projects.
        Section {
          if several || !movable {
            HomeOrderHeading(host: host, movable: movable).plainRow().moveDisabled(true)
          }
          ForEach(shown) { item in
            HomeProjectEditRow(item: item).plainRow()
          }
          .onMove { from, to in move(shown, from: from, to: to) }
          .moveDisabled(!movable)
        }
      }
    }
  }

  /// Moves one project before the one at `to` in its computer's list, or to its end.
  private func move(_ shown: [HomeProject], from: IndexSet, to: Int) {
    guard let index = from.first, to != index, to != index + 1, let path = shown[index].project?.path else { return }
    let before = to < shown.count ? shown[to].project?.path : nil
    shown[index].host.moveProject(path, before: before)
  }

  // MARK: What the rows read

  /// The sessions whose requests Needs you shows: a parent's own, its sub-agents', its children's,
  /// and waiting active Bot work sessions.
  private func askSources(_ needsYou: [HomeNode], botWaiting: [HomeSession]) -> [AskSource] {
    var sources = needsYou.flatMap { node -> [AskSource] in
      var asking = node.subagents.filter(\.waits) + node.children.compactMap(\.asking)
      if let summary = node.session, summary.waits { asking.insert(summary, at: 0) }
      return asking.map { AskSource(host: node.host, sessionId: $0.id, changedAt: $0.updatedAt) }
    }
    for (host, summary) in botWaiting {
      sources.append(AskSource(host: host, sessionId: summary.id, changedAt: summary.updatedAt))
    }
    return sources
  }

  /// The sessions whose running turn a project's row names.
  private func followed(_ projects: [HomeProject]) -> [HomeSession] {
    projects.compactMap { item -> HomeSession? in
      guard let summary = item.runningSession, summary.status.isRunning else { return nil }
      return (item.host, summary)
    }
  }

  /// The tasks in Needs you, whose card shows what they wait for.
  private func viewed(_ needsYou: [HomeNode]) -> [HomeNode] {
    needsYou.filter(\.isTask)
  }

  /// The step sessions of the tasks shown that the lists do not have yet.
  private func missingSteps(_ nodes: [HomeNode]) -> String {
    nodes.compactMap { node -> String? in
      guard let task = node.task, node.host.state.isConnected else { return nil }
      let missing = task.steps.compactMap(\.sessionId).filter { node.host.summaries[$0] == nil }
      return missing.isEmpty ? nil : "\(node.host.id)/\(task.id):\(missing.joined(separator: ","))"
    }
    .joined(separator: ";")
  }

  private func loadSteps(_ nodes: [HomeNode]) async {
    for node in nodes {
      guard let task = node.task, node.host.state.isConnected,
        task.steps.contains(where: { $0.sessionId.map { node.host.summaries[$0] == nil } ?? false })
      else { continue }
      await node.host.loadTaskSessions(task.id)
    }
  }
}

/// Home's bars: the tabs' own top bar on iPhone; on iPad, where Home is the detail column, the
/// navigation bar with search and, when the split sidebar is collapsed, the account entry.
private struct HomeBars: ViewModifier {
  @Environment(AppModel.self) private var app
  @Environment(\.inSplitLayout) private var inSplitLayout

  func body(content: Content) -> some View {
    if inSplitLayout {
      content
        .navigationTitle("Sessions")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .principal) { Text(verbatim: "") }
          AccountToolbarItem()
          ToolbarItem(placement: .topBarTrailing) {
            Button {
              app.open(.overview)
            } label: {
              Image(icon: .overview)
            }
            .accessibilityLabel("Overview")
          }
          ToolbarItem(placement: .topBarTrailing) {
            Button {
              app.open(.search)
            } label: {
              Image(icon: .search)
            }
            .accessibilityLabel("Search")
          }
        }
    } else {
      content.tabTopBar(overview: true)
    }
  }
}
