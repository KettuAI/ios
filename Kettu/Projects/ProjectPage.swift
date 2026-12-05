import KettuKit
import SwiftUI

/// A project's sessions, or a computer's No project ones, pushed from Home: every row of it in the
/// order the computer keeps for it, as the desktop sidebar lists them. The pinned ones lead, the
/// rest follow by day while they are ordered by activity or creation; rows keep their places as
/// their state changes, and one that waits says what in its own second line. The nav bar names the
/// computer and holds the project's menu, with the avatar of a Bot at work there; the archived
/// sessions end the list, and the bar at the foot starts a session in it.
struct ProjectPage: View {
  let host: HostModel
  /// Nil for No project.
  let path: String?
  @Environment(AppModel.self) private var app
  @Environment(\.dismiss) private var dismiss
  @State private var runs = RunLines()
  @State private var views = TaskViews()
  @State private var asks = PendingAsks()
  @State private var query = ""
  /// The reads stop while another page covers this one, so they do not hold up the session
  /// opened from it.
  @State private var onScreen = false
  /// What showed when another page covered it, drawn until it is back, so a session streaming in
  /// front does not draw this page again behind it.
  @State private var covered: [HomeNode]?
  @State private var status: GitStatus?
  @State private var importing = false
  @State private var pickingIcon = false
  @State private var askingRemove = false
  @State private var removing = false
  @State private var failure: String?
  @State private var pushed: Pushed?

  private enum Pushed: Hashable { case terminal, worktreeSettings, worktrees, archived }

  private var project: Project? { path.flatMap { path in host.projects.first { $0.path == path } } }
  private var online: Bool { host.state.isConnected }
  private var repo: Bool { status?.repo != nil || project?.isRepository == true }
  private var name: Text { project.map { Text(verbatim: $0.name) } ?? Text("No project") }

  /// 当前项目之外（含其他项目与其余电脑）仍在等待审批的会话数。
  private var waitingElsewhere: Int {
    let total = app.hosts.reduce(0) { $0 + $1.cachedPermissionCount }
    let local = host.cachedPermissionCount(inProject: path)
    return ExternalNavigationPlanner.waitingPermissionCountElsewhere(totalCount: total, excludedCount: local)
  }

  /// 外部仍有其他会话等待审批时，用带狐狸橙角标的液态玻璃返回按钮透传全局提醒。
  private var showsBadgedBackButton: Bool { waitingElsewhere > 0 }

  /// Its row on Home, which groups the computer's parents by project.
  private var item: HomeProject {
    HomeProject.rows([host]).first { $0.project?.path == path }
      ?? HomeProject(host: host, project: project, nodes: [])
  }

  var body: some View {
    Group {
      if path != nil && project == nil {
        ContentUnavailableView("This project is gone", image: .folderSearch)
      } else {
        page(covered ?? item.nodes)
      }
    }
    .failureAlert($failure, title: "Couldn't remove the project")
  }

  private func page(_ nodes: [HomeNode]) -> some View {
    let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
    let shown = trimmed.isEmpty ? nodes : nodes.filter { $0.matches(trimmed) }
    let groups = groups(shown)
    let archived = archivedCount
    return List {
      Group {
        ForEach(groups) { group in
          if let title = title(group.kind, pinnedShown: groups.first?.kind == .pinned) {
            SectionTitle(text: title, count: group.nodes.count) { EmptyView() }
          }
          ForEach(group.nodes) { node in rows(node) }
        }
        if archived > 0 && trimmed.isEmpty {
          archivedRow(archived)
        }
      }
      .plainRow()
    }
    .environment(\.defaultMinListRowHeight, 0)
    .plainList()
    .contentMargins(.bottom, 24, for: .scrollContent)
    .overlay {
      if shown.isEmpty {
        if !trimmed.isEmpty {
          ContentUnavailableView.search(text: trimmed)
        } else {
          ContentUnavailableView("No sessions yet", image: .sessions, description: emptyNote)
        }
      }
    }
    .searchable(
      text: $query, placement: .navigationBarDrawer(displayMode: .always),
      prompt: Text("Search ^[\(nodes.count) session](inflect: true)")
    )
    .kettuNavigationTitle(name, subtitle: subtitle(count: nodes.count))
    .navigationBarTitleDisplayMode(.inline)
    .navigationBarBackButtonHidden(showsBadgedBackButton)
    .background {
      InteractivePopEnabler(enabled: showsBadgedBackButton, allowPop: true)
        .frame(width: 0, height: 0)
        .accessibilityHidden(true)
    }
    .toolbar { toolbar }
    .kettuSafeAreaBar(edge: .bottom) { newSessionBar }
    .navigationDestination(item: $pushed) { page in destination(page) }
    .sheet(isPresented: $importing) {
      if let project { ImportSessionsSheet(host: host, project: project) }
    }
    .sheet(isPresented: $pickingIcon) {
      if let project { ProjectIconPickerSheet(host: host, project: project) }
    }
    .removeProjectConfirmation($askingRemove, host: host, project: project, remove: remove)
    .onAppear {
      onScreen = true
      covered = nil
    }
    .onDisappear {
      onScreen = false
      covered = nodes
    }
    .task(id: onScreen ? runs.key(followed(nodes)) : nil) {
      if onScreen { await runs.follow(followed(nodes)) }
    }
    .task(id: onScreen ? views.key(opened(nodes)) : nil) {
      if onScreen { await views.refresh(opened(nodes)) }
    }
    .task(id: onScreen ? asks.key(askSources(nodes)) : nil) {
      if onScreen { await asks.refresh(askSources(nodes)) }
    }
    .task(id: onScreen ? missingSteps(nodes) : nil) {
      if onScreen { await loadSteps(nodes) }
    }
    .task(id: online) { await readStatus() }
  }

  /// "MacBook Pro · 9 sessions", after the computer's system mark.
  private func subtitle(count: Int) -> Text {
    let computer = Text("\(Image(host: host.info, size: 12)) \(host.displayName)")
    return Text("\(computer) · \(Text("^[\(count) session](inflect: true)"))")
  }

  private var emptyNote: Text {
    project == nil
      ? Text("No sessions outside a project on \(host.displayName).")
      : Text("Sessions started in \(project?.name ?? "") show here.")
  }

  // MARK: Rows

  private func groups(_ nodes: [HomeNode]) -> [ProjectSessionGroup] {
    let sort = (project == nil ? host.noProject?.sessionSort : project?.sessionSort) ?? .activity
    let order = project == nil ? host.noProject?.sessionOrder : project?.sessionOrder
    return ProjectSessionOrder.groups(
      nodes, sort: sort, order: order, pinnedSort: host.noProject?.pinnedSessionSort ?? .pin,
      pinnedOrder: host.noProject?.pinnedSessionOrder)
  }

  /// A group's title; the rest ordered by name or by hand take one only under Pinned.
  private func title(_ kind: ProjectSessionGroup.Kind, pinnedShown: Bool) -> Text? {
    switch kind {
    case .pinned: Text("Pinned")
    case .today: Text("Today")
    case .yesterday: Text("Yesterday")
    case .thisWeek: Text("Earlier this week")
    case .month(let date):
      Calendar.current.isDate(date, equalTo: .now, toGranularity: .year)
        ? Text(date, format: .dateTime.month(.wide)) : Text(date, format: .dateTime.month(.wide).year())
    case .all: pinnedShown ? Text("Sessions") : nil
    }
  }

  /// A parent's row, and what hangs under it as the row below.
  @ViewBuilder private func rows(_ node: HomeNode) -> some View {
    let open = app.folds.isOpen(node)
    let group = HomeGroup(node)
    switch node.kind {
    case .session(let summary):
      SessionNodeRow(
        node: node, summary: summary, group: group, line: runs.line(host, summary), open: open, inProject: true,
        request: asker(node).flatMap { request($0) }
      ) {
        app.folds.set(node, open: !open)
      }
      .equatable()
    case .task(let task):
      TaskNodeRow(node: node, task: task, group: group, open: open, view: views.view(host, task.id), inProject: true) {
        app.folds.set(node, open: !open)
      }
    }
    if open, !node.children.isEmpty {
      TreeKidsRow(node: node, views: views, runs: runs)
    }
  }

  private var archivedCount: Int {
    host.archivedSessions.count { summary in
      if let path { return !summary.scratch && summary.projectPath == path }
      return summary.scratch
    }
  }

  private func archivedRow(_ count: Int) -> some View {
    Button {
      pushed = .archived
    } label: {
      HStack(spacing: 12) {
        Image(icon: .archive).font(Typography.icon(18)).foregroundStyle(Palette.iconInk).frame(width: 30)
        Text("Archived sessions").font(Typography.body).foregroundStyle(Palette.ink)
        Spacer(minLength: 8)
        Text(count, format: .number).font(Typography.facts).foregroundStyle(Palette.ink3).monospacedDigit()
        Image(icon: .chevronRight).font(Typography.icon(12)).foregroundStyle(.tertiary)
      }
      .padding(.horizontal, 20)
      .padding(.vertical, 13)
      .overlay(alignment: .top) {
        Rectangle().fill(Palette.line).frame(height: 0.5).padding(.horizontal, 20)
      }
      .padding(.top, 14)
      .contentShape(Rectangle())
    }
    .buttonStyle(RowPressStyle())
  }

  // MARK: Bars

  @ToolbarContentBuilder private var toolbar: some ToolbarContent {
    if showsBadgedBackButton {
      ToolbarItem(placement: .topBarLeading) {
        SessionBackButton(count: waitingElsewhere) { dismiss() }
      }
      .kettuSharedBackgroundHidden()
    }
    if let work = botAtWork {
      ToolbarItem(placement: .topBarTrailing) {
        Button {
          app.open(BotRef(hostId: work.home.id, botId: work.bot.id))
        } label: {
          BotAvatarView(
            avatar: work.bot.avatar, size: 28, host: work.home, botId: work.bot.id, fallbackName: work.bot.name
          )
          .overlay(alignment: .bottomTrailing) {
            TypingBadge(live: work.home.state.isConnected).scaleEffect(0.8).offset(x: 6, y: 4)
          }
        }
        .accessibilityLabel(Text("\(work.bot.name) is working here"))
      }
      KettuToolbarSpacer()
    }
    if let project {
      ToolbarItem(placement: .topBarTrailing) {
        menu(project)
      }
    }
  }

  /// The project's panels, opened on its latest session in its own folder, and what the desktop's
  /// project menu does.
  private func menu(_ project: Project) -> some View {
    Menu {
      if let session = item.panelSession {
        Section {
          ForEach([SessionPanel.files, .changes, .artifacts]) { panel in
            Button {
              app.open(.sessionPanel(SessionRef(hostId: host.id, sessionId: session.id), panel))
            } label: {
              Label(panel.title, image: panel.icon)
            }
          }
        }
      }
      Section {
        Button {
          importing = true
        } label: {
          Label("Import sessions…", image: .download)
        }
        .disabled(!online || project.missing)
        if host.terminalAllowed {
          Button {
            pushed = .terminal
          } label: {
            Label("Open in terminal", image: .terminal)
          }
          .disabled(!online || project.missing)
        }
        if repo {
          Button {
            pushed = .worktreeSettings
          } label: {
            Label("Worktree settings…", image: .gitFork)
          }
          .disabled(!online || project.missing)
        }
        if !worktrees.isEmpty {
          Button {
            pushed = .worktrees
          } label: {
            Label("Worktrees", image: .branch)
          }
        }
        Button {
          pickingIcon = true
        } label: {
          Label("Customize icon…", image: .paint)
        }
        .disabled(!online)
      }
      Section {
        Button("Remove project…", image: .folderRemove, role: .destructive) { askingRemove = true }
          .destructiveMenuIcon()
          .disabled(!online || removing)
      }
    } label: {
      Image(icon: .more)
    }
    .menuOrder(.fixed)
    .accessibilityLabel("Project options")
  }

  @ViewBuilder private func destination(_ page: Pushed) -> some View {
    switch page {
    case .terminal:
      if let path { TerminalPage(host: host, cwd: path, repo: repo) }
    case .worktreeSettings:
      if let project { WorktreeSettingsPage(host: host, project: project) }
    case .worktrees:
      ProjectWorktreesPage(host: host, worktrees: worktrees)
    case .archived:
      ArchivedSessionsView(host: host, project: path, repo: repo, noProject: path == nil)
    }
  }

  /// A Bot whose work session runs in this project now, the latest, with the computer it lives on.
  private var botAtWork: (bot: BotView, home: HostModel)? {
    guard let path else { return nil }
    let work = host.summaries.values
      .filter { $0.origin == .botWork && $0.archivedAt == nil && $0.working && !$0.scratch && $0.projectPath == path }
      .max { $0.updatedAt < $1.updatedAt }
    guard let ref = work?.bot else { return nil }
    let homes = ([ref.homeHostId.flatMap(app.host)].compactMap { $0 }) + [host] + app.hosts
    for home in homes {
      if let bot = home.bot(ref.botId) { return (bot: bot, home: home) }
    }
    return nil
  }

  private var newSessionBar: some View {
    ProjectNewSessionBar(
      title: project.map { Text("New session in \($0.name)") } ?? Text("New session"),
      agent: startAgent,
      enabled: online && project?.missing != true
    ) {
      app.startNewSession(NewSessionTarget(hostId: host.id, projectPath: path, noProject: path == nil))
    }
  }

  /// The agent New session starts with here and its model: the last session's on this computer,
  /// else the first in its menu, as New session picks it.
  private var startAgent: (id: String, model: String)? {
    let agents = host.agents.menuAgents
    let last = app.lastSessionPlace
    let wanted = last?.host === host ? last?.agentId ?? "claude-code" : "claude-code"
    guard let id = agents.contains(where: { $0.id == wanted }) ? wanted : agents.first?.id else { return nil }
    let options = host.agentOptions.first { $0.agentId == id }?.startConfig(picks: [:]) ?? []
    let model = options.first { $0.category == .model && !$0.isBoolean }?.valueName
    return (id, model ?? host.agentName(id))
  }

  // MARK: What the rows read

  /// The session whose request a parent's row names: its own, its sub-agent's, else a child's.
  private func asker(_ node: HomeNode) -> SessionSummary? {
    guard let session = node.session else { return nil }
    if session.waits { return session }
    return node.askingSubagent ?? node.askingChild?.asking
  }

  /// What the session asks, as this page read it, else as the request bar last did.
  private func request(_ summary: SessionSummary) -> OpenRequest? {
    asks.ask(host, summary.id) ?? app.requests.asks.ask(host, summary.id)
  }

  private func askSources(_ nodes: [HomeNode]) -> [AskSource] {
    nodes.compactMap { node in
      guard node.needsYou, let summary = asker(node) else { return nil }
      return AskSource(host: host, sessionId: summary.id, changedAt: summary.updatedAt)
    }
  }

  /// The running sessions a row shows: the parents' own, and the children of open ones.
  private func followed(_ nodes: [HomeNode]) -> [HomeSession] {
    nodes.flatMap { node -> [HomeSession] in
      var rows: [HomeSession] = []
      if let summary = node.session, summary.status.isRunning { rows.append((host, summary)) }
      guard app.folds.isOpen(node) else { return rows }
      for child in node.children {
        if case .session(let summary) = child.kind, summary.status.isRunning { rows.append((host, summary)) }
      }
      return rows
    }
  }

  /// The tasks whose steps hang open, whose rounds the rows show.
  private func opened(_ nodes: [HomeNode]) -> [HomeNode] {
    nodes.filter { $0.isTask && app.folds.isOpen($0) }
  }

  /// The step sessions of the tasks shown that the list does not have yet.
  private func missingSteps(_ nodes: [HomeNode]) -> String {
    guard online else { return "" }
    return nodes.compactMap { node -> String? in
      guard let task = node.task else { return nil }
      let missing = task.steps.compactMap(\.sessionId).filter { host.summaries[$0] == nil }
      return missing.isEmpty ? nil : "\(task.id):\(missing.joined(separator: ","))"
    }
    .joined(separator: ";")
  }

  private func loadSteps(_ nodes: [HomeNode]) async {
    for node in nodes {
      guard let task = node.task, online,
        task.steps.contains(where: { $0.sessionId.map { host.summaries[$0] == nil } ?? false })
      else { continue }
      await host.loadTaskSessions(task.id)
    }
  }

  // MARK: The project

  /// The worktrees Kettu made for its sessions here, by folder.
  private var worktrees: [String: [SessionWorktree]] {
    guard let path else { return [:] }
    let live = ProjectRemoval.sessions(host, path).filter { !host.isArchived($0.id) }
    return Dictionary(grouping: live.compactMap(\.worktree), by: \.path)
  }

  private func remove() {
    guard let project else { return }
    removing = true
    Task {
      defer { removing = false }
      do {
        try await host.client.removeProject(project.path)
        dismiss()
      } catch {
        failure = error.localizedDescription
      }
    }
  }

  /// Whether the folder is a Git repository, and the branch template Worktree settings shows.
  private func readStatus() async {
    guard online, let path else { return }
    let watch = GitWatch(client: host.client, projectPath: path)
    defer { Task { try? await watch.stop() } }
    status = try? await watch.status()
    if repo { await WorktreeChoice.shared.readTemplate(host.client, host: host.id, project: path) }
  }
}

/// The glass bar at the foot of a project's page that starts a session in it, naming the agent and
/// model New session starts with.
private struct ProjectNewSessionBar: View {
  let title: Text
  let agent: (id: String, model: String)?
  let enabled: Bool
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 10) {
        Image(icon: .newSession).font(Typography.icon(19)).foregroundStyle(Palette.ink2)
        title
          .font(Typography.scaled(16, relativeTo: .callout))
          .foregroundStyle(Palette.ink3)
          .lineLimit(1)
          .truncationMode(.middle)
        Spacer(minLength: 8)
        if let agent {
          HStack(spacing: 6) {
            AgentMark(agent.id, size: 15)
            Text(verbatim: agent.model)
              .font(Typography.scaled(14.5, .medium, relativeTo: .subheadline))
              .foregroundStyle(Palette.ink)
              .lineLimit(1)
          }
          .padding(.horizontal, 12)
          .frame(height: 38)
          .background(Palette.subtle, in: Capsule())
        }
      }
      .padding(.leading, 18)
      .padding(.trailing, 8)
      .frame(height: 54)
      .contentShape(Capsule())
      .kettuGlass(in: Capsule(), interactive: true, fallback: .tray)
    }
    .buttonStyle(.plain)
    .disabled(!enabled)
    .opacity(enabled ? 1 : 0.5)
    .padding(.horizontal, 12)
    .padding(.bottom, 4)
  }
}

/// The worktrees Kettu made for a project's sessions: each branch with its folder and how many
/// sessions work there.
private struct ProjectWorktreesPage: View {
  let host: HostModel
  let worktrees: [String: [SessionWorktree]]

  var body: some View {
    Form {
      Section {
        ForEach(worktrees.keys.sorted(), id: \.self) { path in
          if let group = worktrees[path], let tree = group.first {
            HStack(spacing: 12) {
              Image(icon: .gitFork).font(Typography.icon(19)).foregroundStyle(Palette.iconInk).frame(width: 30)
              VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: tree.branch).font(Typography.scaled(16, .medium, relativeTo: .callout)).lineLimit(1)
                Text(verbatim: NewSessionView.shortPath(path)).font(Typography.mono(12, relativeTo: .caption))
                  .foregroundStyle(Palette.ink3).lineLimit(1).truncationMode(.middle)
              }
              Spacer(minLength: 8)
              HStack(spacing: 6) {
                Image(icon: .sessions).font(Typography.icon(14)).foregroundStyle(Palette.faint)
                Text(group.count, format: .number)
              }
              .font(Typography.scaled(13.5, relativeTo: .footnote))
              .foregroundStyle(Palette.ink2)
            }
          }
        }
      } footer: {
        FormFootnoteMark {
          Text("Made by Kettu for its sessions.")
        }
      }
    }
    .formPage(Text("Worktrees"))
  }
}
