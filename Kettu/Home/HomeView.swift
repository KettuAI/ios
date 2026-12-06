import KettuKit
import SwiftUI

/// 首页（Sessions Tab 根页）：顶栏电脑范围 + 问候与状态 + 顶部跨机 Bots 横排（B3）+ Projects 列表。
/// 多台电脑且范围为 All 时默认按电脑分组（H1，对齐桌面端），亦可在 Projects `•••` 菜单（M1）中切换平铺、
/// 排序方式与空项目显示，并支持按电脑分组双层拖拽（项目同步桌面 + 电脑本机排序）及平铺跨机自由拖拽。
struct HomeView: View {
  @Environment(AppModel.self) private var app
  @Environment(\.inSplitLayout) private var inSplitLayout
  @State private var runs = RunLines()
  /// Home's reads of running sessions stop while another page covers it, so they do not hold up
  /// the session opened from it.
  @State private var onScreen = false
  /// What Home showed when another page covered it. Drawn from this until it is back, so the
  /// summaries of a session streaming in front do not draw Home again behind it.
  @State private var covered: Covered?
  /// The projects and Bots are being put in order.
  @State private var editing = false
  /// 按电脑分组模式下进入编辑排序时的当前分段（项目顺序 / 电脑顺序）。
  @State private var orderTab: HomeOrderTab = .projects

  private struct Covered {
    let groups: HomeGroups
    let snapshot: HomeProjectsSnapshot
    let empty: Bool
  }

  /// The computer the list is filtered to, while it is still paired.
  private var filtered: HostModel? { app.hostFilter.flatMap(app.host) }
  private var hosts: [HostModel] { filtered.map { [$0] } ?? app.hosts }
  /// Several computers are shown, so each row names its own.
  private var several: Bool { app.hosts.count > 1 && filtered == nil }
  /// 当前是否以「按电脑分组」方式展示项目区。
  private var isGrouped: Bool { several && app.homeProjectLayout == .computer }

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

  /// 当前所有可见主机分组是否均已折叠（用于菜单内「全部折叠 / 全部展开」切换）。
  private var allHostsCollapsed: Bool {
    !hosts.isEmpty && hosts.allSatisfy { !app.folds.isOpen(key: homeHostFoldKey($0.id), defaultOpen: true) }
  }

  var body: some View {
    let groups = covered?.groups ?? HomeGroups(merging: hosts.map(\.homeGroups))
    let nodes = groups.all
    let snapshot =
      covered?.snapshot
      ?? HomeProjectsSnapshot.build(
        hosts: hosts,
        several: several,
        layout: app.homeProjectLayout,
        sort: app.homeProjectSort,
        showEmpty: app.homeShowEmptyProjects,
        flatOrder: app.homeFlatProjectOrder
      )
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
        HomeGreeting(line: greetingLine(nodes: nodes, running: groups.running), chosen: filtered)
          .padding(.bottom, 4)
        if let filtered, filtered.isOffline {
          offline(filtered)
        }
        HomeBotsSection(
          hosts: hosts,
          editing: editing,
          several: several,
          onEditOrder: { enterEditOrder(snapshot: snapshot) }
        )
        if empty {
          HomeEmpty()
        } else {
          HomeProjectsSectionBar(
            count: snapshot.visibleProjectCount,
            several: several,
            grouped: isGrouped,
            editing: editing,
            hiddenEmptyCount: snapshot.hiddenEmptyCount,
            allCollapsed: allHostsCollapsed,
            hosts: hosts,
            onEnterEditOrder: { enterEditOrder(snapshot: snapshot) },
            onDoneEditing: { withAnimation(.snappy) { editing = false } },
            onToggleCollapseAll: toggleCollapseAll
          )
          if snapshot.flatItems.isEmpty && snapshot.hiddenEmptyCount == 0, let filtered {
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
          editOrderContent(snapshot: snapshot)
        } else {
          browseContent(snapshot: snapshot)
        }
      }
    }
    // Allow compact rows without forcing a minimum list row height.
    .environment(\.defaultMinListRowHeight, 0)
    .environment(\.editMode, .constant(editing ? .active : .inactive))
    .plainList()
    .contentMargins(.bottom, 24, for: .scrollContent)
    .modifier(HomeBars())
    .onChange(of: app.hostFilter) {
      editing = false
      orderTab = .projects
    }
    .onChange(of: app.homeProjectLayout) {
      editing = false
      orderTab = .projects
    }
    .onAppear {
      onScreen = true
      covered = nil
    }
    .onDisappear {
      onScreen = false
      editing = false
      covered = Covered(groups: groups, snapshot: snapshot, empty: empty)
    }
    .task(id: onScreen ? runs.key(followed(snapshot.allDisplayedItems)) : nil) {
      if onScreen { await runs.follow(followed(snapshot.allDisplayedItems)) }
    }
    .task(id: onScreen ? missingSteps(nodes) : nil) {
      if onScreen { await loadSteps(nodes) }
    }
  }

  /// Running counts sessions at work now and not waiting for the user, who is counted once, under
  /// need you: the requests of the computers shown, as the request bar holds them.
  private func greetingLine(nodes: [HomeNode], running: [HomeNode]) -> HomeGreeting.Line {
    if isEmpty { return .empty }
    if !reaching.isEmpty && filtered == nil { return .reaching(reaching) }
    let ready = nodes.count { OverviewRow.state($0) == .ready }
    let requests = app.requests.items(in: app, on: hosts)
    return .status(
      requests: requests.count, requestAgents: requests.flatMap(\.agentIds),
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

  // MARK: Projects 浏览与排序

  /// The running turn a project's row names, when it names one session.
  private func run(_ item: HomeProject) -> RunLine? {
    item.runningSession.flatMap { runs.line(item.host, $0) }
  }

  /// 进入拖拽排序模式：若当前为非自定义排序则自动切回 `.custom`（平铺态先以当前视觉顺序做种子防止跳变）。
  private func enterEditOrder(snapshot: HomeProjectsSnapshot) {
    if app.homeProjectSort != .custom {
      if several && app.homeProjectLayout == .flat {
        app.seedFlatProjectOrder(snapshot.flatItems.map(\.id))
      }
      app.homeProjectSort = .custom
    }
    orderTab = .projects
    withAnimation(.snappy) { editing = true }
  }

  /// 一键全部折叠或全部展开当前显示的电脑分组。
  private func toggleCollapseAll() {
    let nextOpen = allHostsCollapsed
    withAnimation(.snappy(duration: 0.22)) {
      for host in hosts {
        app.folds.set(key: homeHostFoldKey(host.id), open: nextOpen)
      }
    }
  }

  /// 正常浏览态的项目区内容：多机按电脑分组时渲染可折叠 Host 组，平铺或单机时直接平展。
  @ViewBuilder private func browseContent(snapshot: HomeProjectsSnapshot) -> some View {
    if isGrouped {
      ForEach(Array(snapshot.groups.enumerated()), id: \.element.id) { index, group in
        let foldKey = homeHostFoldKey(group.host.id)
        let isOpen = app.folds.isOpen(key: foldKey, defaultOpen: true)
        HomeHostSectionHeader(
          group: group,
          isFirst: index == 0,
          collapsed: !isOpen,
          onToggle: {
            withAnimation(.snappy(duration: 0.22)) {
              app.folds.set(key: foldKey, open: !isOpen)
            }
          },
          onEditOrder: { enterEditOrder(snapshot: snapshot) }
        )
        .plainRow()
        if isOpen {
          if group.items.isEmpty && group.hiddenEmptyCount > 0 {
            HomeHostEmptyProjectsNote(hiddenCount: group.hiddenEmptyCount) {
              withAnimation(.snappy) { app.homeShowEmptyProjects = true }
            }
            .plainRow()
          } else if group.items.isEmpty {
            HomeHostNoProjectsHint(host: group.host)
              .plainRow()
          } else {
            ForEach(group.items) { item in
              HomeProjectRow(item: item, run: run(item), several: several, showHostPill: false)
                .equatable()
                .plainRow()
            }
          }
        }
      }
    } else {
      if snapshot.flatItems.isEmpty && snapshot.hiddenEmptyCount > 0 {
        HomeHostEmptyProjectsNote(hiddenCount: snapshot.hiddenEmptyCount) {
          withAnimation(.snappy) { app.homeShowEmptyProjects = true }
        }
        .plainRow()
      } else {
        ForEach(snapshot.flatItems) { item in
          HomeProjectRow(item: item, run: run(item), several: several, showHostPill: several)
            .equatable()
            .plainRow()
        }
      }
    }
  }

  /// 编辑排序态内容：
  /// - 多机按电脑分组：提供 `Projects | Computers` 分段（项目同步桌面、电脑顺序存本机）；
  /// - 多机平铺：单列表跨电脑自由拖拽（存本机 `homeFlatProjectOrder`）；
  /// - 单机视图：直接编辑该电脑项目顺序（同步桌面）。
  @ViewBuilder private func editOrderContent(snapshot: HomeProjectsSnapshot) -> some View {
    if isGrouped {
      Picker("Reorder target", selection: $orderTab) {
        Text("Projects").tag(HomeOrderTab.projects)
        Text("Computers").tag(HomeOrderTab.computers)
      }
      .pickerStyle(.segmented)
      .labelsHidden()
      .padding(.horizontal, 20)
      .padding(.top, 4)
      .padding(.bottom, 8)
      .plainRow()
      .moveDisabled(true)

      if orderTab == .computers {
        orderComputersRows()
      } else {
        orderGroupedProjectsRows()
      }
    } else if several {
      orderFlatProjectsRows(items: snapshot.allFlatEditableItems)
    } else {
      orderGroupedProjectsRows()
    }
  }

  /// 按电脑分组态（或单机态）的项目拖拽列表：每台电脑一个 `Section`，保证项目仅在所属主机内重排并同步桌面端。
  @ViewBuilder private func orderGroupedProjectsRows() -> some View {
    ForEach(hosts) { host in
      let allForHost = HomeProject.rows(for: host)
      let noProject = allForHost.first { $0.project == nil }
      let shown = allForHost.filter { $0.project != nil }
      if noProject != nil || !shown.isEmpty {
        let movable = host.state.isConnected && shown.allSatisfy { $0.project?.movable == true }
        Section {
          if several || !movable {
            HomeOrderHeading(host: host, movable: movable, showSyncNote: several)
              .plainRow()
              .moveDisabled(true)
          }
          if let noProject {
            HomeProjectEditRow(item: noProject)
              .plainRow()
              .moveDisabled(true)
          }
          ForEach(shown) { item in
            HomeProjectEditRow(item: item).plainRow()
          }
          .onMove { from, to in moveHostProject(shown, from: from, to: to) }
          .moveDisabled(!movable)
        }
      }
    }
  }

  /// 按电脑分组态的「电脑顺序」拖拽列表：离线电脑同样可自由拖动调整顺序。
  @ViewBuilder private func orderComputersRows() -> some View {
    Section {
      ForEach(hosts) { host in
        let count = host.projects.count { $0.archivedAt == nil }
        HomeOrderComputerRow(host: host, projectCount: count).plainRow()
      }
      .onMove { from, to in
        withAnimation(.snappy) { app.moveHosts(from: from, to: to) }
      }
    }
    Text("Applies to Home and the computer switcher on this iPhone. Offline computers can still be reordered.")
      .font(Typography.scaled(12.5, relativeTo: .caption))
      .foregroundStyle(Palette.ink3)
      .padding(.horizontal, 20)
      .padding(.top, 10)
      .plainRow()
      .moveDisabled(true)
  }

  /// 多机平铺态的跨电脑自由拖拽列表：允许包含 `No project` 和离线项目在内任意混排，仅保存在本机。
  @ViewBuilder private func orderFlatProjectsRows(items: [HomeProject]) -> some View {
    Section {
      ForEach(items) { item in
        HomeProjectFlatEditRow(item: item).plainRow()
      }
      .onMove { from, to in
        let ids = items.map(\.id)
        withAnimation(.snappy) { app.moveFlatProjects(ids, from: from, to: to) }
      }
    }
    Text("Flat order is saved on this iPhone across computers, without changing desktop project order.")
      .font(Typography.scaled(12.5, relativeTo: .caption))
      .foregroundStyle(Palette.ink3)
      .padding(.horizontal, 20)
      .padding(.top, 10)
      .plainRow()
      .moveDisabled(true)
  }

  /// Moves one project before the one at `to` in its computer's list, or to its end.
  private func moveHostProject(_ shown: [HomeProject], from: IndexSet, to: Int) {
    guard let index = from.first, to != index, to != index + 1, let path = shown[index].project?.path else { return }
    let before = to < shown.count ? shown[to].project?.path : nil
    shown[index].host.moveProject(path, before: before)
  }

  // MARK: What the rows read

  /// The sessions whose running turn a project's row names.
  private func followed(_ projects: [HomeProject]) -> [HomeSession] {
    projects.compactMap { item -> HomeSession? in
      guard let summary = item.runningSession, summary.status.isRunning else { return nil }
      return (item.host, summary)
    }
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
