import KettuKit
import SwiftUI
import UniformTypeIdentifiers

/// Local persistence key for the collapsed state of the Home Bots strip.
enum HomeBotsStripStorage {
  static let collapsedKey = "homeBotsCollapsed"
}

/// Home's horizontal Bots strip (12-10 hi-fi spec):
/// - Collapsible header (`Bots N` + chevron; collapsed row shows orange `N waiting` if any, keeping `+`).
/// - Direct hold-and-drag reorder in place (no separate Edit order screen); hold without moving opens preview peek + menu.
/// - No computer name under avatars; in `All` view only, shows a 22pt bottom-right OS corner badge (13pt glyph).
/// - Top-right status indicator: orange dot = waiting, animated 3 dots = working, blue dot = done unseen, gray dot = waiting on offline computer.
/// - 8pt top padding on the strip so status dots are never clipped.
struct HomeBotsStrip: View {
  let hosts: [HostModel]
  /// True when viewing All across multiple paired computers (shows the bottom-right OS corner badge).
  var several = false
  /// Optional override for selecting a Bot (e.g. iPad sidebar opening a Bot beside the sidebar).
  var onOpenBot: ((BotRef) -> Void)?
  @Environment(AppModel.self) private var app
  @Environment(\.scenePhase) private var scenePhase
  @AppStorage(HomeBotOrder.key) private var saved = ""
  @AppStorage(HomeBotsStripStorage.collapsedKey) private var collapsed = false
  @State private var idleCleanupOpen = false
  @State private var drag = BotDragSession()

  var body: some View {
    let bots = HomeBotOrder.ordered(
      hosts.flatMap { host in host.bots.map { HostBot(host: host, bot: $0) } },
      saved: saved
    )
    let onlineHosts = hosts.filter { $0.state.isConnected }
    let creator = onlineHosts.first
    let idleBots = computeIdleBots(from: bots)
    let waitingTotal = bots.reduce(0) { sum, item in
      let count = max(item.bot.needsYouCount, item.host.waitingBotWorkCount(for: item.bot.id))
      if count > 0 { return sum + count }
      return sum + (item.bot.status == .needsYou ? 1 : 0)
    }

    if !bots.isEmpty || creator != nil {
      VStack(alignment: .leading, spacing: 0) {
        header(count: bots.count, waiting: waitingTotal, onlineHosts: onlineHosts)

        if !collapsed {
          ScrollView(.horizontal) {
            HStack(alignment: .top, spacing: 6) {
              ForEach(bots) { item in
                tile(item, shown: bots)
              }
              if bots.isEmpty, !onlineHosts.isEmpty {
                newBotTile(onlineHosts: onlineHosts)
              }
            }
            .padding(.horizontal, 14)
            .padding(.top, 8)
            .padding(.bottom, 2)
            .onDrop(
              of: [UTType.plainText],
              delegate: BotStripContainerDropDelegate(session: drag)
            )
            .modifier(BotDropLifecycleObserver(session: drag))
          }
          .scrollIndicators(.hidden)
          .onScrollPhaseChange { _, newPhase in
            if newPhase != .idle {
              drag.scrollDidBegin()
            }
          }

          if !idleBots.isEmpty {
            idleBanner(idleBots)
          }
        }
      }
      .onChange(of: collapsed) { drag.end() }
      .onChange(of: hosts.map(\.id)) { drag.end() }
      .onChange(of: bots.map(\.id)) { _, ids in drag.reconcileVisibleBots(ids) }
      .onChange(of: idleCleanupOpen) { _, open in if open { drag.end() } }
      .onChange(of: scenePhase) { _, phase in drag.scenePhaseChanged(isActive: phase == .active) }
      .onDisappear { drag.end() }
      .sheet(isPresented: $idleCleanupOpen) {
        HomeBotsStripIdleSheet(items: idleBots)
      }
    }
  }

  private func header(count: Int, waiting: Int, onlineHosts: [HostModel]) -> some View {
    HStack(spacing: 6) {
      Button {
        withAnimation(.snappy(duration: 0.22)) {
          collapsed.toggle()
        }
      } label: {
        HStack(spacing: 5) {
          Text("Bots")
          if count > 0 {
            Text(count, format: .number)
              .foregroundStyle(Palette.faint)
              .fontWeight(.regular)
              .monospacedDigit()
          }
          Image(icon: collapsed ? .chevronRight : .chevronDown)
            .font(Typography.icon(13, .medium))
            .foregroundStyle(Palette.faint)
        }
        .padding(.vertical, 2)
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityAddTraits(.isHeader)
      .accessibilityValue(collapsed ? Text("Collapsed") : Text("Expanded"))

      Spacer(minLength: 4)

      if collapsed && waiting > 0 {
        HStack(spacing: 5) {
          Circle()
            .fill(Palette.attDot)
            .frame(width: 7, height: 7)
          Text("\(waiting) waiting")
            .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
            .foregroundStyle(Palette.att)
            .monospacedDigit()
        }
        .lineLimit(1)
        .fixedSize()
      }

      if !onlineHosts.isEmpty {
        newBotTrigger(onlineHosts: onlineHosts)
      }
    }
    .font(Typography.section)
    .foregroundStyle(Palette.ink3)
    .padding(.horizontal, 20)
    .padding(.top, 18)
    .padding(.bottom, collapsed ? 2 : 2)
  }

  @ViewBuilder private func newBotTrigger(onlineHosts: [HostModel]) -> some View {
    if onlineHosts.count == 1, let host = onlineHosts.first {
      Button {
        app.open(.newBot(NewBotRoute(hostId: host.id)))
      } label: {
        Image(icon: .plus)
          .font(Typography.icon(16))
          .frame(width: 30, height: 22)
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel("New Bot")
    } else {
      Menu {
        ForEach(onlineHosts) { host in
          Button {
            app.open(.newBot(NewBotRoute(hostId: host.id)))
          } label: {
            Label {
              Text(verbatim: host.displayName)
            } icon: {
              Image(host: host.info)
            }
          }
        }
      } label: {
        Image(icon: .plus)
          .font(Typography.icon(16))
          .frame(width: 30, height: 22)
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel("New Bot")
    }
  }

  @ViewBuilder private func newBotTile(onlineHosts: [HostModel]) -> some View {
    if onlineHosts.count == 1, let host = onlineHosts.first {
      Button {
        app.open(.newBot(NewBotRoute(hostId: host.id)))
      } label: {
        HomeBotsStripNewTile()
      }
      .buttonStyle(.plain)
    } else {
      Menu {
        ForEach(onlineHosts) { host in
          Button {
            app.open(.newBot(NewBotRoute(hostId: host.id)))
          } label: {
            Label {
              Text(verbatim: host.displayName)
            } icon: {
              Image(host: host.info)
            }
          }
        }
      } label: {
        HomeBotsStripNewTile()
      }
      .buttonStyle(.plain)
    }
  }

  @ViewBuilder private func tile(_ item: HostBot, shown: [HostBot]) -> some View {
    let isDragging = drag.draggingId == item.id
    let isDropTarget = drag.dropTargetId == item.id && drag.draggingId != item.id
    let base = Button {
      drag.end()
      let ref = BotRef(hostId: item.host.id, botId: item.bot.id)
      if let onOpenBot {
        onOpenBot(ref)
      } else {
        app.open(ref)
      }
    } label: {
      HomeBotsStripTile(
        item: item,
        showCornerOS: several,
        isDragging: isDragging,
        isDropTarget: isDropTarget
      )
    }
    .buttonStyle(.plain)

    if shown.count > 1 {
      // Attach `.onDrag` before `.contextMenu` so UIKit's context menu lift hands off cleanly
      // into dragging when the finger moves, while holding still opens the preview peek + menu.
      base
        .onDrag {
          drag.begin(item.id)
        } preview: {
          HomeBotsStripTile(item: item, showCornerOS: several)
            .padding(6)
        }
        .modifier(BotDragLifecycleObserver(session: drag))
        .contextMenu {
          menu(item)
        } preview: {
          HomeBotsStripPeek(item: item)
            .environment(app)
            .onAppear { drag.contextMenuDidAppear() }
            .onDisappear { drag.contextMenuDidDisappear() }
        }
        .onDrop(
          of: [UTType.plainText],
          delegate: BotStripDropDelegate(
            targetId: item.id,
            allBots: shown,
            session: drag,
            saved: $saved
          )
        )
    } else {
      base
        .contextMenu {
          menu(item)
        } preview: {
          HomeBotsStripPeek(item: item)
            .environment(app)
            .onAppear { drag.contextMenuDidAppear() }
            .onDisappear { drag.contextMenuDidDisappear() }
        }
    }
  }

  @ViewBuilder private func menu(_ item: HostBot) -> some View {
    let live = item.host.state.isConnected
    Section {
      Button {
        drag.end()
        let ref = BotRef(hostId: item.host.id, botId: item.bot.id)
        if let onOpenBot { onOpenBot(ref) } else { app.open(ref) }
      } label: {
        Label("Open Bot", image: .chat)
      }
      Button {
        drag.end()
        startNewChat(for: item)
      } label: {
        Label("New chat", image: .newSession)
      }
      .disabled(!live)
      Button {
        drag.end()
        app.open(.botPanel(BotPanelRoute(hostId: item.host.id, botId: item.bot.id, tab: .tasks)))
      } label: {
        Label("Tasks", image: .taskDaily)
      }
    }
    Section {
      Button {
        drag.end()
        item.host.setBotPaused(item.bot.id, paused: !item.bot.paused)
      } label: {
        Label(item.bot.paused ? "Resume" : "Pause", image: item.bot.paused ? .play : .pause)
      }
      .disabled(!live)
      Button {
        drag.end()
        app.open(.botSettings(BotSettingsRoute(hostId: item.host.id, botId: item.bot.id, tab: .brain)))
      } label: {
        Label("Bot settings", image: .settings)
      }
      .disabled(!live)
    }
  }

  private func startNewChat(for item: HostBot) {
    Task {
      if let result = try? await item.host.newBotChat(item.bot.id) {
        app.open(.botChat(BotChatRoute(hostId: item.host.id, botId: item.bot.id, chatId: result.chatId)))
      } else {
        app.open(BotRef(hostId: item.host.id, botId: item.bot.id))
      }
    }
  }

  private func computeIdleBots(from bots: [HostBot]) -> [HostBot] {
    let now = Date().timeIntervalSince1970 * 1000
    return bots.filter { item in
      guard item.host.state.isConnected else { return false }
      let isChannelDefault = item.host.botChannels.contains {
        $0.config.defaultBotId == item.bot.id || $0.connection(for: item.bot.id) != nil
      }
      return item.bot.isIdleEligible(now: now, hasRoutine: false, isChannelDefault: isChannelDefault)
    }
  }

  private func idleBanner(_ idleBots: [HostBot]) -> some View {
    HStack(spacing: 10) {
      Image(icon: .bot)
        .font(Typography.icon(15))
        .foregroundStyle(Palette.ink3)
        .fixedSize()
      Text("^[\(idleBots.count) Bot](inflect: true) idle for 30+ days")
        .font(Typography.scaled(12.5, relativeTo: .footnote))
        .foregroundStyle(Palette.ink2)
        .lineLimit(1)
        .truncationMode(.tail)
      Spacer(minLength: 6)
      Button("Review") {
        idleCleanupOpen = true
      }
      .font(Typography.scaled(12.5, .semibold, relativeTo: .footnote))
      .foregroundStyle(Palette.primaryInk)
      .buttonStyle(.plain)
      .fixedSize()

      Button {
        dismissIdle(idleBots)
      } label: {
        Image(icon: .close)
          .font(Typography.icon(13))
          .foregroundStyle(Palette.ink3)
          .frame(width: 22, height: 22)
      }
      .buttonStyle(.plain)
      .fixedSize()
      .accessibilityLabel("Dismiss")
    }
    .padding(.horizontal, 12)
    .padding(.vertical, 8)
    .background(Palette.subtle, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    .padding(.horizontal, 16)
    .padding(.top, 8)
  }

  private func dismissIdle(_ items: [HostBot]) {
    let grouped = Dictionary(grouping: items, by: \.host.id)
    for (_, group) in grouped {
      guard let host = group.first?.host else { continue }
      let ids = group.map(\.bot.id)
      Task { await host.dismissIdleBots(ids) }
    }
  }
}

/// Shared drag-and-drop session controller for horizontal Bot strips so active slot, drop target,
/// anti-jitter swap cooldown, and drag end/cancel/scene-lifecycle cleanup stay synchronized without
/// relying solely on `NSItemProvider.deinit`.
@Observable
final class BotDragSession {
  /// Bot ID currently rendering the translucent dashed drag placeholder (`nil` until an actual
  /// drag session activates, so long-press context menus never leave stuck placeholders).
  private(set) var draggingId: String?
  /// Currently highlighted target Bot ID during an active drag.
  private(set) var dropTargetId: String?
  @ObservationIgnored private var state = BotDragState()
  @ObservationIgnored private var cleanupTask: Task<Void, Never>?

  isolated deinit {
    cleanupTask?.cancel()
    cleanupTask = nil
  }

  /// Whether a local Bot drag (prepared or active) can be accepted by strip drop targets.
  var canAcceptDrop: Bool { state.canAcceptDrop }

  func begin(_ botId: String) -> NSItemProvider {
    let (token, transition) = state.begin(botId: botId)
    apply(transition)
    return BotDragItemProvider(botId: botId) { [weak self] in
      Task { @MainActor [weak self] in
        self?.providerDidDeallocate(token: token)
      }
    }
  }

  func dragSessionDidActivate() {
    apply(state.markSessionActive())
  }

  func dropEnteredTile(_ targetId: String) -> String? {
    let (movingBotId, transition) = state.dropEnteredTile(targetId)
    apply(transition)
    return movingBotId
  }

  func dropUpdatedTile(_ targetId: String) -> Bool {
    let (accepted, transition) = state.dropUpdatedTile(targetId)
    apply(transition)
    return accepted
  }

  func dropExitedTile(_ targetId: String) {
    apply(state.dropExitedTile(targetId))
  }

  func dropEnteredContainer() {
    apply(state.dropEnteredContainer())
  }

  func dropUpdatedContainer() -> Bool {
    let (accepted, transition) = state.dropUpdatedContainer()
    apply(transition)
    return accepted
  }

  func dropExitedContainer() {
    apply(state.dropExitedContainer())
  }

  func performDrop() -> Bool {
    let (handled, transition) = state.performDrop()
    apply(transition)
    return handled
  }

  func recordSwap(to targetId: String, now: TimeInterval = ProcessInfo.processInfo.systemUptime) -> Bool {
    state.recordSwap(to: targetId, now: now)
  }

  func contextMenuDidAppear() {
    apply(state.contextMenuDidAppear())
  }

  func contextMenuDidDisappear() {
    apply(state.contextMenuDidDisappear())
  }

  func scrollDidBegin() {
    apply(state.scrollDidBegin())
  }

  func scenePhaseChanged(isActive: Bool) {
    apply(state.scenePhaseChanged(isActive: isActive))
  }

  func reconcileVisibleBots(_ visibleBotIds: [String]) {
    apply(state.reconcileVisibleBots(visibleBotIds))
  }

  func end() {
    apply(state.end())
  }

  private func providerDidDeallocate(token: BotDragState.Token) {
    apply(state.providerDidDeallocate(token: token))
  }

  private func expire(token: BotDragState.Token) {
    if state.activeToken == token {
      cleanupTask = nil
    }
    apply(state.expire(token: token))
  }

  private func apply(_ transition: BotDragState.Transition) {
    if transition.didActivateDrag {
      UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }
    let nextDragging = state.visibleDraggingId
    if draggingId != nextDragging {
      draggingId = nextDragging
    }
    let nextTarget = state.dropTargetId
    if dropTargetId != nextTarget {
      dropTargetId = nextTarget
    }
    switch transition.cleanup {
    case .unchanged:
      break
    case .cancel:
      cleanupTask?.cancel()
      cleanupTask = nil
    case .schedule(let token, let delay):
      cleanupTask?.cancel()
      cleanupTask = Task { [weak self] in
        try? await Task.sleep(for: .seconds(delay))
        guard !Task.isCancelled else { return }
        self?.expire(token: token)
      }
    }
  }
}

/// Observes SwiftUI drag session phase transitions on iOS 27+ so drag end/cancel clears state
/// immediately even when a drag is cancelled or dropped outside the Bot strip.
struct BotDragLifecycleObserver: ViewModifier {
  let session: BotDragSession

  func body(content: Content) -> some View {
    if #available(iOS 27.0, *) {
      content.onDragSessionUpdated { dragSession in
        switch dragSession.phase {
        case .initial:
          break
        case .active:
          session.dragSessionDidActivate()
        case .ending, .ended, .dataTransferCompleted:
          session.end()
        @unknown default:
          break
        }
      }
    } else {
      content
    }
  }
}

/// Observes SwiftUI drop session lifecycle on iOS 27+ so exiting or ending a drop clears strip
/// drag visuals promptly.
struct BotDropLifecycleObserver: ViewModifier {
  let session: BotDragSession

  func body(content: Content) -> some View {
    if #available(iOS 27.0, *) {
      content.onDropSessionUpdated { dropSession in
        switch dropSession.phase {
        case .entering, .active:
          break
        case .exiting:
          session.dropExitedContainer()
        case .ended, .dataTransferCompleted:
          session.end()
        @unknown default:
          break
        }
      }
    } else {
      content
    }
  }
}

/// Process-local drag item provider whose token-guarded deallocation acts as a secondary fallback
/// cleanup if a drag ends outside the Bot strip.
private nonisolated final class BotDragItemProvider: NSItemProvider, @unchecked Sendable {
  private let onEnd: @Sendable () -> Void

  init(botId: String, onEnd: @escaping @Sendable () -> Void) {
    self.onEnd = onEnd
    super.init()
    registerObject(botId as NSString, visibility: .ownProcess)
  }

  deinit {
    onEnd()
  }
}

/// Live in-place drag-to-reorder delegate for Bot tiles on Home.
struct BotStripDropDelegate: DropDelegate {
  let targetId: String
  let allBots: [HostBot]
  let session: BotDragSession
  @Binding var saved: String

  func validateDrop(info: DropInfo) -> Bool {
    session.canAcceptDrop
  }

  func dropEntered(info: DropInfo) {
    guard let moving = session.dropEnteredTile(targetId), moving != targetId else { return }
    guard session.recordSwap(to: targetId) else { return }
    // Re-evaluate against the latest saved order so rapid multi-tile drags never use a stale snapshot.
    let current = HomeBotOrder.ordered(allBots, saved: saved)
    guard let next = HomeBotOrder.move(moving, to: targetId, shown: current, saved: saved) else { return }
    UISelectionFeedbackGenerator().selectionChanged()
    withAnimation(.snappy(duration: 0.2)) {
      saved = next
    }
  }

  func dropUpdated(info: DropInfo) -> DropProposal? {
    DropProposal(operation: session.dropUpdatedTile(targetId) ? .move : .cancel)
  }

  func dropExited(info: DropInfo) {
    session.dropExitedTile(targetId)
  }

  func performDrop(info: DropInfo) -> Bool {
    session.performDrop()
  }
}

/// Container-level drop delegate covering inter-tile gaps and strip padding so drops anywhere in
/// the Bot strip complete cleanly without leaving drag visuals stuck.
struct BotStripContainerDropDelegate: DropDelegate {
  let session: BotDragSession

  func validateDrop(info: DropInfo) -> Bool {
    session.canAcceptDrop
  }

  func dropEntered(info: DropInfo) {
    session.dropEnteredContainer()
  }

  func dropUpdated(info: DropInfo) -> DropProposal? {
    DropProposal(operation: session.dropUpdatedContainer() ? .move : .cancel)
  }

  func dropExited(info: DropInfo) {
    session.dropExitedContainer()
  }

  func performDrop(info: DropInfo) -> Bool {
    session.performDrop()
  }
}

/// Single Bot tile on Home's strip (12-10 spec):
/// - 54pt avatar + name only (no computer name under avatar).
/// - Bottom-right 22pt OS corner badge (13pt glyph) only when `showCornerOS` is true (`All` view).
/// - Top-right status indicator: orange dot = waiting, animated 3 dots = working, blue dot = done unseen, gray dot = waiting on offline computer.
private struct HomeBotsStripTile: View {
  let item: HostBot
  let showCornerOS: Bool
  var isDragging = false
  var isDropTarget = false

  private var bot: BotView { item.bot }
  private var host: HostModel { item.host }

  var body: some View {
    let asks = bot.needsYouCount > 0 || bot.status == .needsYou || host.waitingBotWorkCount(for: bot.id) > 0
    let runs = bot.activeCount > 0 || bot.status == .running
    let waitsOfflineHost = bot.pendingHostCount > 0
    let faded = bot.paused || host.isOffline
    let tileStatus: BotStatus =
      if bot.paused {
        .paused
      } else if asks {
        .needsYou
      } else if runs {
        .running
      } else {
        .idle
      }

    VStack(spacing: 5) {
      BotAvatarView(
        avatar: bot.avatar,
        size: 54,
        status: tileStatus,
        unread: bot.unread,
        isPrivate: bot.isPrivate,
        offline: host.isOffline,
        host: host,
        botId: bot.id,
        fallbackName: bot.name,
        showStatusDot: false
      )
      .grayscale(bot.paused ? 1 : 0)
      .opacity(isDragging ? 0.35 : (faded ? 0.5 : 1))
      .overlay {
        if isDragging {
          RoundedRectangle(cornerRadius: 15, style: .continuous)
            .strokeBorder(Palette.control.opacity(0.55), style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
        } else if isDropTarget {
          RoundedRectangle(cornerRadius: 15, style: .continuous)
            .strokeBorder(Palette.control, lineWidth: 2)
        }
      }
      .overlay(alignment: .topTrailing) {
        topRightStatus(asks: asks, runs: runs, waitsOfflineHost: waitsOfflineHost)
      }
      .overlay(alignment: .bottomTrailing) {
        if showCornerOS {
          HostIcon(host.info, size: 13, relativeTo: .caption2)
            .foregroundStyle(Palette.ink2)
            .frame(width: 22, height: 22)
            .raised(.control, in: Circle())
            .offset(x: 5, y: 5)
        }
      }

      Text(verbatim: bot.name)
        .font(Typography.scaled(12.5, asks ? .medium : .regular, relativeTo: .caption))
        .foregroundStyle(asks ? Palette.att : Palette.ink2)
        .opacity(isDragging ? 0.45 : 1)
        .lineLimit(1)
        .frame(maxWidth: 66)
    }
    .frame(width: 68)
    .scaleEffect(isDragging ? 0.94 : (isDropTarget ? 1.04 : 1))
    .animation(.snappy(duration: 0.18), value: isDragging)
    .animation(.snappy(duration: 0.18), value: isDropTarget)
    .contentShape(Rectangle())
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(
      showCornerOS ? Text(verbatim: "\(bot.name), \(host.displayName)") : Text(verbatim: bot.name)
    )
    .accessibilityValue(stateLabel(asks: asks, runs: runs, waitsOfflineHost: waitsOfflineHost))
  }

  @ViewBuilder private func topRightStatus(asks: Bool, runs: Bool, waitsOfflineHost: Bool) -> some View {
    if asks {
      AskDot(size: 12, ground: Palette.app)
        .offset(x: 5, y: -5)
    } else if runs {
      TypingBadge(live: host.state.isConnected)
        .offset(x: 7, y: -5)
    } else if bot.unread {
      Circle()
        .fill(Palette.control)
        .frame(width: 12, height: 12)
        .overlay(Circle().stroke(Palette.app, lineWidth: 2))
        .offset(x: 5, y: -5)
    } else if waitsOfflineHost {
      Circle()
        .fill(Palette.faint)
        .frame(width: 12, height: 12)
        .overlay(Circle().stroke(Palette.app, lineWidth: 2))
        .offset(x: 5, y: -5)
    }
  }

  private func stateLabel(asks: Bool, runs: Bool, waitsOfflineHost: Bool) -> Text {
    if asks { return Text("Needs you") }
    if runs { return Text("Running") }
    if bot.paused { return Text("Paused") }
    if bot.unread { return Text("Done") }
    if waitsOfflineHost { return Text("Waiting for a computer") }
    return Text(verbatim: "")
  }
}

private struct HomeBotsStripNewTile: View {
  var body: some View {
    VStack(spacing: 6) {
      RoundedRectangle(cornerRadius: 15, style: .continuous)
        .strokeBorder(Palette.line, style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
        .frame(width: 54, height: 54)
        .overlay { Image(icon: .plus).font(Typography.icon(20)).foregroundStyle(Palette.ink3) }
      Text("New Bot")
        .font(Typography.scaled(12.5, relativeTo: .caption))
        .foregroundStyle(Palette.ink2)
        .lineLimit(1)
    }
    .frame(width: 68)
    .contentShape(Rectangle())
  }
}

/// Preview peek shown above a Bot's long-press context menu.
private struct HomeBotsStripPeek: View {
  let item: HostBot

  var body: some View {
    let requests = item.host.requests(forBot: item.bot.id)
    let working = requests.filter { $0.status == .running || $0.status == .waitingUser }
    let queued = requests.filter { $0.status == .received || $0.status == .queued || $0.status == .waitingHost }
    let done = requests.filter { request in
      request.status == .delivered
        && request.endedAt.map { Calendar.current.isDateInToday(Date(timeIntervalSince1970: $0 / 1000)) } == true
    }
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 12) {
        BotAvatarView(
          avatar: item.bot.avatar,
          size: 44,
          host: item.host,
          botId: item.bot.id,
          fallbackName: item.bot.name
        )
        VStack(alignment: .leading, spacing: 1) {
          Text(verbatim: item.bot.name).font(Typography.body.weight(.semibold)).foregroundStyle(Palette.ink)
          Text(verbatim: [item.host.displayName, model].compactMap { $0 }.joined(separator: " · "))
            .font(Typography.facts)
            .foregroundStyle(Palette.ink3)
        }
        .lineLimit(1)
      }
      .padding(.bottom, 4)
      if working.isEmpty && queued.isEmpty && done.isEmpty {
        Text(item.bot.paused ? "Paused" : "Nothing to do right now")
          .font(Typography.facts)
          .foregroundStyle(Palette.ink3)
          .padding(.top, 10)
      }
      group(Text("Working"), working) { request in
        if request.status == .waitingUser {
          AskDot(ground: Palette.card)
        } else {
          DotMatrix(phase: .chase, size: 13)
        }
      }
      group(Text("Queued"), queued) { _ in
        Image(icon: .clock).font(Typography.icon(14)).foregroundStyle(Palette.ink3)
      }
      group(Text("Done today"), done) { _ in
        Image(icon: .check).font(Typography.icon(14)).foregroundStyle(Palette.ok)
      }
    }
    .padding(16)
    .frame(width: 340, alignment: .leading)
    .background(Palette.card)
  }

  private var model: String? {
    guard let model = item.bot.model else { return nil }
    let options = item.host.agentOptions.first { $0.agentId == item.bot.agentId }
    let choices = options?.config.first { $0.category == .model }?.choices ?? []
    return choices.first { $0.value == model }?.name ?? model
  }

  @ViewBuilder private func group<Mark: View>(
    _ title: Text, _ requests: [BotRequest], @ViewBuilder mark: @escaping (BotRequest) -> Mark
  ) -> some View {
    if !requests.isEmpty {
      title
        .font(Typography.section)
        .foregroundStyle(Palette.ink3)
        .padding(.top, 12)
        .padding(.bottom, 2)
      ForEach(requests.prefix(3)) { request in
        HStack(spacing: 10) {
          mark(request).frame(width: 18)
          Text(verbatim: request.title)
            .font(Typography.body)
            .foregroundStyle(Palette.ink)
            .lineLimit(1)
          Spacer(minLength: 8)
          Text(verbatim: request.projectName)
            .font(Typography.facts)
            .foregroundStyle(Palette.ink3)
            .lineLimit(1)
            .layoutPriority(-1)
        }
        .padding(.vertical, 6)
      }
    }
  }
}

private struct HomeBotsStripIdleSheet: View {
  let items: [HostBot]
  @Environment(\.dismiss) private var dismiss
  @State private var selectedIds: Set<String> = []
  @State private var working = false
  @State private var failure: String?

  var body: some View {
    NavigationStack {
      Form {
        Section {
          ForEach(items) { item in
            let picked = selectedIds.contains(item.id)
            Button {
              if picked { selectedIds.remove(item.id) } else { selectedIds.insert(item.id) }
            } label: {
              HStack(spacing: 12) {
                Image(icon: picked ? .checkCircle : .circle)
                  .font(Typography.icon(19))
                  .foregroundStyle(picked ? Palette.danger : Palette.ink3)
                BotAvatarView(
                  avatar: item.bot.avatar,
                  size: 36,
                  isPrivate: item.bot.isPrivate,
                  host: item.host,
                  botId: item.bot.id,
                  fallbackName: item.bot.name
                )
                VStack(alignment: .leading, spacing: 2) {
                  Text(verbatim: item.bot.name)
                    .font(Typography.scaled(15, .medium, relativeTo: .callout))
                    .foregroundStyle(Palette.ink)
                  Text(verbatim: "\(item.host.displayName) · \(lastActiveLabel(item.bot))")
                    .font(Typography.facts)
                    .foregroundStyle(Palette.ink3)
                }
                Spacer(minLength: 6)
              }
              .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
          }
        } header: {
          Text("Idle for 30+ days")
        } footer: {
          Text("Deleting removes the Bot and its workspace files while keeping historical work sessions.")
        }

        Section {
          Button(role: .destructive) {
            deleteSelected()
          } label: {
            HStack {
              Spacer()
              if working {
                DotMatrix(phase: .chase, size: 14)
              } else {
                Text("Delete ^[\(selectedIds.count) selected Bot](inflect: true)")
                  .fontWeight(.semibold)
              }
              Spacer()
            }
          }
          .disabled(selectedIds.isEmpty || working)

          Button {
            dismissAll()
          } label: {
            HStack {
              Spacer()
              Text("Keep all & dismiss reminder")
              Spacer()
            }
          }
          .disabled(working)
        }
      }
      .navigationTitle("Clean up idle Bots")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Close") { dismiss() }
        }
      }
      .failureAlert($failure, title: "Couldn't clean up Bots")
    }
    .onAppear {
      selectedIds = Set(items.map(\.id))
    }
  }

  private func lastActiveLabel(_ bot: BotView) -> String {
    if let ts = bot.lastWorkTimestamp {
      return String(localized: "Last active \(BotV2Labels.relativeTime(ts))")
    }
    return String(localized: "Never active")
  }

  private func deleteSelected() {
    let targets = items.filter { selectedIds.contains($0.id) }
    guard !targets.isEmpty else { return }
    working = true
    Task {
      defer { working = false }
      for item in targets {
        do {
          try await item.host.deleteBot(item.bot.id, keepSessions: true)
        } catch {
          failure = error.localizedDescription
          return
        }
      }
      dismiss()
    }
  }

  private func dismissAll() {
    working = true
    Task {
      defer { working = false }
      let grouped = Dictionary(grouping: items, by: \.host.id)
      for (_, group) in grouped {
        guard let host = group.first?.host else { continue }
        await host.dismissIdleBots(group.map(\.bot.id))
      }
      dismiss()
    }
  }
}
