import KettuKit
import SwiftUI
import UIKit

/// A Bot on the computer it lives on; its route opens the Bot's main chat.
struct BotRef: Hashable, Codable {
  var hostId: String
  var botId: String
}

/// A Bot's chat. It opens on the main chat, and its other chats open in the same place from the
/// button at the bar's end. The Bot's picture, name and state sit over the thread and open About.
/// A chat without a message yet has the same header over a greeting and a few things to ask for.
struct BotChatView: View {
  private struct PendingBotModel: Equatable {
    var agentId: String
    var model: String?
    var effort: String?
    var mode: String? = nil
  }

  private enum FirstCard: Equatable {
    case model
    case mode
  }

  let host: HostModel
  let botId: String
  var chatId: String = "main"
  var draftQuote: String? = nil

  @Environment(AppModel.self) private var app
  @Environment(\.splitCanDockColumns) private var splitCanDockColumns
  @Environment(\.tabletWorkbench) private var tabletWorkbench
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @AppStorage(ComposerPreferences.returnToSendKey) private var returnToSend = false

  @State private var currentChatId: String
  /// Tracks a chat ID that has already been observed with a live session so only remotely deleted
  /// populated chats passively fall back to `defaultChat`, never a newly started empty chat.
  @State private var seenPopulatedChatId: String?
  @State private var asks = PendingAsks()
  @State private var selectedWaitingId: String?
  @State private var messageInstead = false
  @State private var firstDraft = ""
  @State private var firstAttachments: DraftAttachments?
  @State private var firstChoosingPhotos = false
  @State private var firstTakingPhoto = false
  @State private var firstChoosingFiles = false
  @State private var firstSendState: BotFirstMessageState
  @State private var firstFocused = false
  @State private var firstCaret = 0
  @State private var firstMoveCaret: Int?
  @State private var firstSlashHighlighted = 0
  @State private var firstSlashPopover = SlashPopoverState()
  @State private var firstCompletedSlash: CompletedSlash?
  @State private var firstPreparedFor: String?
  @State private var firstCard: FirstCard?
  @State private var firstComposerArea: CGRect = .zero
  @State private var firstControlTop: CGFloat = 0
  @State private var firstSafeTop: CGFloat?
  @State private var firstKeyboard = KeyboardInsetObserver()
  @State private var pendingModel: PendingBotModel?
  @State private var showPausedCalls = false
  @State private var showArchived = false
  @State private var header = BotHeaderState()
  /// The room an empty chat has between its header and the composer.
  @State private var emptyHeight: CGFloat = 0
  @State private var showQuickDispatch = false
  @State private var didApplyQuote = false
  @State private var renameTarget: BotChat?
  @State private var renameDraft = ""
  @State private var deleteTarget: BotChat?

  init(host: HostModel, botId: String, chatId: String = "main", draftQuote: String? = nil) {
    self.host = host
    self.botId = botId
    self.chatId = chatId
    self.draftQuote = draftQuote
    _currentChatId = State(initialValue: chatId)
    let initialBot = host.bot(botId)
    let initialSeenPopulated = initialBot?.chat(id: chatId)?.sessionId?.isEmpty == false ? chatId : nil
    _seenPopulatedChatId = State(initialValue: initialSeenPopulated)
    let initialTarget = BotFirstMessageTarget(hostId: host.id, botId: botId, chatId: chatId)
    let initialChatId =
      initialBot.map {
        BotChatResolution.resolve(
          bot: $0,
          hostId: host.id,
          requestedChatId: chatId,
          allowDefaultFallback: initialSeenPopulated == chatId,
          firstSendState: BotFirstMessageState(target: initialTarget)
        ).effectiveChatId
      } ?? chatId
    _firstSendState = State(
      initialValue: BotFirstMessageState(
        target: BotFirstMessageTarget(hostId: host.id, botId: botId, chatId: initialChatId)
      )
    )
  }

  private var activeFirstAttachments: DraftAttachments? {
    firstAttachments?.host === host ? firstAttachments : nil
  }

  /// Long pastes above this threshold attach as a "Pasted text" file, matching ComposerArea.
  private static let pastedTextChars = 10_000

  private var bot: BotView? { host.bot(botId) }

  private var chatResolution: BotChatResolution? {
    guard let bot else { return nil }
    return BotChatResolution.resolve(
      bot: bot,
      hostId: host.id,
      requestedChatId: currentChatId,
      allowDefaultFallback: seenPopulatedChatId == currentChatId,
      firstSendState: firstSendState
    )
  }

  private var chat: BotChat? {
    chatResolution?.chat
  }

  private var isDefaultChat: Bool {
    chatResolution?.isDefaultChat ?? false
  }

  private var currentFirstMessageTarget: BotFirstMessageTarget {
    BotFirstMessageTarget(hostId: host.id, botId: botId, chatId: chatResolution?.effectiveChatId ?? currentChatId)
  }

  private var sendingFirst: Bool {
    firstSendState.isSending(for: currentFirstMessageTarget)
  }

  private var sendError: String? {
    firstSendState.sendError(for: currentFirstMessageTarget)
  }

  private var resolvedSessionId: String? {
    chatResolution?.sessionId
  }

  /// 是否是全 Bot 唯一一条尚未发送任何消息的空白默认槽位。
  private var isSoleEmptyChat: Bool {
    guard let bot else { return false }
    let openCount = bot.allChats.filter { !$0.archived }.count
    return openCount <= 1 && resolvedSessionId == nil
  }

  /// 当前对话是否可归档/关闭（仅有消息，或存在其他未归档对话时允许）。
  private var canDismissCurrentChat: Bool {
    guard let chat, !chat.archived else { return false }
    return !isSoleEmptyChat
  }

  /// 当前对话是否可永久删除（除全 Bot 唯一一条空白默认槽位外皆可永久删除）。
  private var canDeleteCurrentChat: Bool {
    guard let chat else { return false }
    return chat.archived || !isSoleEmptyChat
  }

  private func displayTitle(for chat: BotChat, bot: BotView) -> String {
    BotDisplay.chatTitle(chat, bot: bot, on: host)
  }

  private var activeWorkRequest: BotRequest? {
    guard let bot else { return nil }
    return host.requests(forBot: bot.id)
      .filter { $0.archivedAt == nil && ($0.status == .running || $0.status == .queued || $0.status == .received) }
      .sorted { $0.updatedAt > $1.updatedAt }
      .first
  }

  /// 收集当前 Bot 下全部已升级等待用户审批的工作项（审批必须经由 Home Host 上的 Bot 对话转发）。
  private var waitingWorkItems: [WaitingBotWork] {
    guard let bot else { return [] }
    var seen: Set<String> = []
    var out: [WaitingBotWork] = []

    let botRequests = host.requests(forBot: bot.id).filter { $0.archivedAt == nil }
    for req in botRequests where req.status == .waitingUser {
      let targetHost = req.targetHostId.flatMap { app.host($0) } ?? (req.targetHostId == nil ? host : nil)
      let target = BotWorkApprovalTarget.resolve(bot: bot, request: req)
      let key = target.entryId ?? req.sessionId ?? "req/\(req.id)"
      guard seen.insert(key).inserted else { continue }
      let summary = req.sessionId.flatMap { targetHost?.summary($0) }
      let chatSummary = target.chatSessionId.flatMap { host.summary($0) }
      out.append(
        WaitingBotWork(
          id: key,
          botId: bot.id,
          botName: bot.name,
          request: req,
          homeHost: host,
          approvalSessionId: target.chatSessionId,
          approvalEntryId: target.entryId,
          approvalChatId: target.chatId,
          targetHost: targetHost,
          sessionId: req.sessionId,
          summary: summary,
          title: req.title.isEmpty ? (summary?.shownTitle ?? bot.name) : req.title,
          projectName: req.projectName.isEmpty
            ? (summary.map { targetHost?.projectName($0.projectPath) ?? "" } ?? "")
            : req.projectName,
          hostName: req.targetHostName.isEmpty ? (targetHost?.displayName ?? host.displayName) : req.targetHostName,
          sourceKind: req.source.kind,
          sourceLabel: req.source.badgeLabel,
          updatedAt: max(req.updatedAt, max(summary?.updatedAt ?? 0, chatSummary?.updatedAt ?? 0))
        )
      )
    }

    return out.sorted { $0.updatedAt > $1.updatedAt }
  }

  /// 需由底部 `BotWorkApprovalDock` 跨对话承接的待审批项：
  /// 若某项正上报在当前已打开的 Bot 对话中，则交由 `SessionScreen` 原生 `RequestDock` 处理，避免双 Dock 冲突与回闪。
  private var dockWaitingWorkItems: [WaitingBotWork] {
    waitingWorkItems.filter { item in
      guard let currentSid = resolvedSessionId, let approvalSid = item.approvalSessionId else { return true }
      return currentSid != approvalSid
    }
  }

  private var askSources: [AskSource] {
    dockWaitingWorkItems.compactMap { item in
      guard let approvalSessionId = item.approvalSessionId else { return nil }
      let chatUpdated = item.homeHost.summary(approvalSessionId)?.updatedAt ?? 0
      return AskSource(
        host: item.homeHost,
        sessionId: approvalSessionId,
        changedAt: max(item.updatedAt, chatUpdated)
      )
    }
  }

  private var shouldShowApprovalDock: Bool {
    !dockWaitingWorkItems.isEmpty && !messageInstead
  }

  var body: some View {
    Group {
      if let bot {
        let headerCtx = makeHeaderContext(bot: bot)
        Group {
          if let sessionId = resolvedSessionId {
            SessionScreen(
              model: host.session(sessionId),
              botHeader: headerCtx,
              botApprovalDock: shouldShowApprovalDock ? AnyView(approvalDock) : nil
            )
            .id("\(host.id)/\(sessionId)")
            .onAppear { applyQuoteIfNeeded(sessionId: sessionId) }
            .onScrollGeometryChange(for: Bool.self) { scroll in
              // Up from the end by more than a glance; a thread that fits is always at its end.
              scroll.contentSize.height + scroll.contentInsets.bottom - scroll.visibleRect.maxY > 120
            } action: { _, away in
              header.setAway(away)
            }
          } else {
            emptyChatView(bot)
          }
        }
        .safeAreaInset(edge: .top, spacing: 0) {
          VStack(spacing: 0) {
            BotChatHeader(bot: bot, host: host, line: headline(bot), state: header, open: headerCtx.onOpenAbout)
              .zIndex(1)
            if bot.paused, host.state.isConnected { pausedBar(bot) }
          }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in
          header.setTyping(true)
        }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in
          header.setTyping(false)
        }
      } else {
        ContentUnavailableView(
          "Bot not found",
          image: .bot,
          description: Text("This Bot was removed or its computer is not available.")
        )
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.app)
      }
    }
    .drawer(isPresented: $showPausedCalls) {
      if let bot { BotPausedCallsDrawer(bot: bot) }
    }
    .drawer(isPresented: $showArchived) {
      BotArchivedChatsDrawer(host: host, botId: botId) { switchToChat($0) }
    }
    .drawer(isPresented: $showQuickDispatch) {
      if let bot { BotJobDrawer(host: host, bot: bot) }
    }
    .alert(
      "Rename chat",
      isPresented: Binding(get: { renameTarget != nil }, set: { if !$0 { renameTarget = nil } })
    ) {
      TextField("Chat title", text: $renameDraft)
      Button("Cancel", role: .cancel) { renameTarget = nil }
      Button("Save") {
        if let target = renameTarget, let bot {
          let title = renameDraft.trimmingCharacters(in: .whitespacesAndNewlines)
          renameTarget = nil
          if !title.isEmpty { renameCurrentChat(target, bot: bot, title: title) }
        }
      }
    }
    .alert(
      deleteTarget.flatMap { target in
        bot.map { String(localized: "Delete “\(displayTitle(for: target, bot: $0))”?") }
      } ?? "",
      isPresented: Binding(get: { deleteTarget != nil }, set: { if !$0 { deleteTarget = nil } }),
      presenting: deleteTarget
    ) { target in
      Button("Delete permanently", role: .destructive) {
        deleteTarget = nil
        if let bot { deleteCurrentChat(target, bot: bot) }
      }
      if !target.archived && canDismissCurrentChat {
        Button("Archive instead") {
          deleteTarget = nil
          if let bot { archiveCurrentChat(target, bot: bot) }
        }
      }
      Button("Cancel", role: .cancel) { deleteTarget = nil }
    } message: { _ in
      if let bot {
        Text(
          "This permanently deletes all messages in this chat and cannot be undone. \(bot.name)'s memory, workspace, grants and running work sessions are not affected."
        )
      }
    }
    .task(id: asks.key(askSources)) {
      await asks.refresh(askSources)
    }
    .onAppear {
      ensureFirstAttachments()
      if let draftQuote, !didApplyQuote, resolvedSessionId == nil {
        firstDraft = draftQuote
        let endOffset = (draftQuote as NSString).length
        firstCaret = endOffset
        firstMoveCaret = endOffset
        didApplyQuote = true
        firstFocused = true
      }
    }
    .onChange(of: host.id, initial: true) { oldId, newId in
      if oldId != newId {
        switchToChat(chatId)
      } else {
        ensureFirstAttachments()
      }
    }
    .onChange(of: resolvedSessionId, initial: true) { _, sid in
      if let sid, !sid.isEmpty {
        firstCard = nil
        if bot?.chat(id: currentChatId)?.sessionId?.isEmpty == false {
          seenPopulatedChatId = currentChatId
        }
      }
    }
    .trackBotVisibility(host: host, botId: botId, chatSessionId: resolvedSessionId)
    .onChange(of: dockWaitingWorkItems.map(\.id)) { old, new in
      if new.contains(where: { !old.contains($0) }) || new.isEmpty {
        messageInstead = false
      }
    }
    .onChange(of: host.state.isConnected) { _, isConnected in
      if !isConnected { firstCard = nil }
    }
    .onChange(of: shouldShowApprovalDock) { _, shown in
      if shown { firstCard = nil }
    }
    .onChange(of: botId) {
      switchToChat(chatId)
    }
    .onChange(of: chatId) { _, next in
      if currentChatId != next {
        switchToChat(next)
      }
    }
    .onChange(of: currentFirstMessageTarget) { _, next in
      firstSendState.syncTarget(to: next)
    }
    .attachmentPickers(
      activeFirstAttachments, photos: $firstChoosingPhotos, camera: $firstTakingPhoto, files: $firstChoosingFiles
    )
    .onChange(of: firstChoosingPhotos) { wasOpen, open in
      if wasOpen && !open { firstKeyboard.scheduleReconcileAfterModalDismiss() }
    }
    .onChange(of: firstTakingPhoto) { wasOpen, open in
      if wasOpen && !open { firstKeyboard.scheduleReconcileAfterModalDismiss() }
    }
    .onChange(of: firstChoosingFiles) { wasOpen, open in
      if wasOpen && !open { firstKeyboard.scheduleReconcileAfterModalDismiss() }
    }
  }

  private func ensureFirstAttachments() {
    if firstAttachments?.host !== host {
      firstAttachments = DraftAttachments(host: host, kept: false)
    }
  }

  private func resolvedTarget(for nextChatId: String, allowDefaultFallback: Bool) -> BotFirstMessageTarget {
    let fallbackTarget = BotFirstMessageTarget(hostId: host.id, botId: botId, chatId: nextChatId)
    let resolvedChatId =
      bot.map {
        BotChatResolution.resolve(
          bot: $0,
          hostId: host.id,
          requestedChatId: nextChatId,
          allowDefaultFallback: allowDefaultFallback,
          firstSendState: BotFirstMessageState(target: fallbackTarget)
        ).effectiveChatId
      } ?? nextChatId
    return BotFirstMessageTarget(hostId: host.id, botId: botId, chatId: resolvedChatId)
  }

  private func switchToChat(_ nextChatId: String) {
    currentChatId = nextChatId
    let nextSeenPopulated = bot?.chat(id: nextChatId)?.sessionId?.isEmpty == false ? nextChatId : nil
    seenPopulatedChatId = nextSeenPopulated
    firstSendState.switchTarget(
      to: resolvedTarget(for: nextChatId, allowDefaultFallback: nextSeenPopulated == nextChatId)
    )
    firstDraft = ""
    firstCaret = 0
    firstMoveCaret = nil
    firstFocused = false
    firstSlashHighlighted = 0
    firstSlashPopover = SlashPopoverState()
    firstCompletedSlash = nil
    pendingModel = nil
    firstCard = nil
    firstAttachments?.removeAll()
    firstAttachments = DraftAttachments(host: host, kept: false)
    firstKeyboard.reconcileNow()
  }

  private func startNewChat(_ bot: BotView) {
    let target = BotNewChatTarget(hostId: host.id, botId: bot.id)
    guard let token = firstSendState.beginNewChat(for: target) else { return }
    let requestHost = host
    Task {
      do {
        let result = try await requestHost.newBotChat(target.botId)
        guard firstSendState.completeNewChat(token) else { return }
        switchToChat(result.chatId)
      } catch {
        guard firstSendState.failNewChat(token) else { return }
        requestHost.actionError = requestHost.words(for: error)
      }
    }
  }

  private func headline(_ bot: BotView) -> BotStateLine {
    if isDefaultChat || !host.state.isConnected {
      return BotDisplay.stateLine(for: bot, on: host, computers: app.hosts.count)
    }
    return BotStateLine(text: chat.map { displayTitle(for: $0, bot: bot) } ?? String(localized: "New chat"))
  }

  /// The chats that are not this one and have something the user has not seen or must answer.
  private func hasNewElsewhere(_ bot: BotView) -> Bool {
    let shown = chatResolution?.effectiveChatId ?? currentChatId
    return bot.allChats.contains { other in
      guard !other.archived, other.id != shown, let id = other.sessionId else { return false }
      let attention = host.summary(id)?.attention
      return attention == .unread || attention == .permission
    }
  }

  private func openSettings(_ bot: BotView, _ page: BotSettingsRoute.Tab) {
    app.open(.botSettings(BotSettingsRoute(hostId: host.id, botId: bot.id, tab: page)))
  }

  private func openAbout(_ bot: BotView) {
    if let tabletWorkbench, tabletWorkbench.canDock {
      tabletWorkbench.toggle()
    } else {
      app.open(.botAbout(BotRef(hostId: host.id, botId: bot.id)))
    }
  }

  private func makeHeaderContext(bot: BotView) -> BotChatHeaderContext {
    BotChatHeaderContext(
      bot: bot,
      host: host,
      chatCeiling: bot.chatCeiling(for: chat),
      isOutsideGroup: chat?.isOutsideGroup == true,
      activeWorkRequest: activeWorkRequest,
      hasNewElsewhere: hasNewElsewhere(bot),
      chats: { chatItems(bot) },
      onOpenAbout: { openAbout(bot) },
      onQuickDispatch: { showQuickDispatch = true },
      onOpenProjects: { openSettings(bot, .projects) },
      onOpenEntries: { openSettings(bot, .channels) },
      onOpenActiveWork: { openActiveWork() }
    )
  }

  // MARK: - Chats

  private func chatItems(_ bot: BotView) -> [PopItem] {
    BotChatsMenu.items(
      bot, on: host, current: chatResolution?.effectiveChatId ?? currentChatId, pick: { switchToChat($0) },
      new: { startNewChat(bot) }, archived: { showArchived = true }, this: thisChatItems(bot))
  }

  /// What can be done with the chat on screen.
  private func thisChatItems(_ bot: BotView) -> [PopItem] {
    guard let chat, !isSoleEmptyChat else { return [] }
    let offline = !host.state.isConnected
    var items: [PopItem] = [
      .row(String(localized: "Rename"), icon: .rename, disabled: offline) {
        renameDraft = displayTitle(for: chat, bot: bot)
        renameTarget = chat
      }
    ]
    if chat.isDefaultCandidate, !bot.isDefaultChat(chat) {
      items.append(
        .row(String(localized: "Make it the main chat"), icon: .home, disabled: offline) {
          setCurrentChatAsDefault(chat, bot: bot)
        })
    }
    if canDismissCurrentChat {
      items.append(
        .row(String(localized: "Archive"), icon: .archive, disabled: offline) { archiveCurrentChat(chat, bot: bot) })
    }
    if canDeleteCurrentChat {
      items.append(
        .row(String(localized: "Delete…"), icon: .trash, danger: true, disabled: offline) { deleteTarget = chat })
    }
    return items
  }

  private func renameCurrentChat(_ target: BotChat, bot: BotView, title: String) {
    Task {
      do {
        _ = try await host.renameBotChat(botId: bot.id, chatId: target.id, title: title)
      } catch {
        host.actionError = host.words(for: error)
      }
    }
  }

  private func setCurrentChatAsDefault(_ target: BotChat, bot: BotView) {
    let title = displayTitle(for: target, bot: bot)
    Task {
      do {
        _ = try await host.setBotDefaultChat(botId: bot.id, chatId: target.id)
        app.toast = Toast(
          message: String(localized: "“\(title)” is now the main chat"),
          action: String(localized: "OK")
        ) {}
      } catch {
        host.actionError = host.words(for: error)
      }
    }
  }

  private func archiveCurrentChat(_ target: BotChat, bot: BotView) {
    let wasDefault = bot.isDefaultChat(target)
    let isEmpty = target.sessionId == nil && resolvedSessionId == nil
    let title = displayTitle(for: target, bot: bot)
    Task {
      do {
        let updated = try await host.archiveBotChat(botId: bot.id, chatId: target.id)
        switchToChat(updated.defaultChat?.id ?? "main")
        guard !isEmpty else { return }
        let nextDefault = wasDefault ? updated.defaultChat : nil
        let message: String =
          if wasDefault, let nextDefault, nextDefault.sessionId != nil {
            String(
              localized: "Archived “\(title)”; “\(displayTitle(for: nextDefault, bot: updated))” is now the main chat")
          } else {
            String(localized: "Archived “\(title)”")
          }
        app.toast = Toast(message: message) {
          Task { _ = try? await host.restoreBotChat(botId: bot.id, chatId: target.id) }
        }
      } catch {
        host.actionError = host.words(for: error)
      }
    }
  }

  private func deleteCurrentChat(_ target: BotChat, bot: BotView) {
    let wasDefault = !target.archived && bot.isDefaultChat(target)
    let title = displayTitle(for: target, bot: bot)
    Task {
      do {
        let updated = try await host.deleteBotChat(botId: bot.id, chatId: target.id)
        switchToChat(updated.defaultChat?.id ?? "main")
        let nextDefault = wasDefault ? updated.defaultChat : nil
        let message: String =
          if wasDefault, let nextDefault, nextDefault.sessionId != nil {
            String(
              localized: "Deleted “\(title)”; “\(displayTitle(for: nextDefault, bot: updated))” is now the main chat")
          } else {
            String(localized: "Deleted “\(title)”")
          }
        app.toast = Toast(message: message, action: String(localized: "OK")) {}
      } catch {
        host.actionError = host.words(for: error)
      }
    }
  }

  private func applyQuoteIfNeeded(sessionId: String) {
    guard let draftQuote, !draftQuote.isEmpty, !didApplyQuote else { return }
    didApplyQuote = true
    let model = host.session(sessionId)
    if model.draft.isEmpty {
      model.draft = draftQuote
    } else if !model.draft.contains(draftQuote) {
      model.draft = draftQuote + "\n" + model.draft
    }
    model.focusComposer = true
  }

  /// Under the header while the Bot is paused: what it turned away, and Resume.
  private func pausedBar(_ bot: BotView) -> some View {
    let calls = bot.pausedCalls?.count ?? 0
    return HStack(spacing: 12) {
      if calls > 0 {
        Button {
          showPausedCalls = true
        } label: {
          HStack(spacing: 2) {
            Text("\(calls) calls turned away")
            Image(icon: .chevronRight).font(Typography.icon(12))
          }
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
      } else {
        Text("Takes no new work")
      }
      Button {
        host.setBotPaused(bot.id, paused: false)
      } label: {
        Label("Resume", image: .play).labelStyle(.titleAndIcon)
      }
      .buttonStyle(.secondary(.small))
    }
    .font(Typography.scaled(13.5, relativeTo: .footnote))
    .foregroundStyle(Palette.ink3)
    .padding(.bottom, 10)
    .frame(maxWidth: .infinity)
    .background(Palette.app)
  }

  @ViewBuilder private var approvalDock: some View {
    BotWorkApprovalDock(
      items: dockWaitingWorkItems,
      selectedId: $selectedWaitingId,
      asks: asks,
      onOpenApprovalChat: { item in
        app.open(.botChat(BotChatRoute(hostId: item.homeHost.id, botId: item.botId, chatId: item.approvalChatId)))
      },
      onOpenSession: { targetHost, sessionId in
        app.open(SessionRef(hostId: targetHost.id, sessionId: sessionId), regular: splitCanDockColumns)
      },
      onReplyInstead: {
        withAnimation(.easeOut(duration: 0.2)) { messageInstead = true }
      }
    )
    .padding(.horizontal, 8)
    .padding(.bottom, 6)
  }

  // MARK: - 空白新对话 / 首次主对话空态

  private func emptyChatView(_ bot: BotView) -> some View {
    let headerCtx = makeHeaderContext(bot: bot)
    return ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        if isDefaultChat {
          Text(
            "Hi, I’m \(bot.name). I split work into jobs, hand each to a session, and report back here. What should I take care of first?"
          )
          .font(Typography.prose())
          .foregroundStyle(Palette.threadInk)
          .lineSpacing(5)
          .padding(.horizontal, 20)
          .padding(.top, 6)
        } else {
          Text("Shares \(bot.name)’s memory and access, from a clean page.")
            .font(Typography.scaled(14.5, relativeTo: .subheadline))
            .foregroundStyle(Palette.ink3)
            .multilineTextAlignment(.center)
            .lineSpacing(2)
            .padding(.horizontal, 40)
            .frame(maxWidth: .infinity)
            .padding(.top, 6)
        }
        Spacer(minLength: 24)
        starters(bot)
      }
      .frame(maxWidth: 680)
      .frame(minHeight: emptyHeight, alignment: .top)
      .frame(maxWidth: .infinity)
    }
    .scrollBounceBehavior(.basedOnSize)
    .onGeometryChange(for: CGFloat.self) {
      $0.size.height
    } action: { next in
      if GeometrySafety.valueChangedMeaningfully(from: emptyHeight, to: next) { emptyHeight = next }
    }
    // 底部使用自管键盘垫高底栏，采用滚动即收起键盘并在拖拽开始时兜底释放焦点。
    .scrollDismissesKeyboard(.immediately)
    .onScrollPhaseChange { oldPhase, phase in
      if oldPhase != .interacting && phase == .interacting {
        firstKeyboard.dismissKeyboard()
      }
      if phase == .idle { firstKeyboard.reconcileIfNeeded() }
    }
    .background { Palette.app.ignoresSafeArea() }
    .safeAreaInset(edge: .bottom, spacing: 0) {
      KeyboardSafeBottomBar(observer: firstKeyboard) {
        Group {
          if shouldShowApprovalDock {
            approvalDock
              .transition(.move(edge: .bottom).combined(with: .opacity))
          } else {
            firstComposerStack(bot, header: headerCtx)
          }
        }
        .frame(maxWidth: .infinity)
      }
      .frame(maxWidth: .infinity)
    }
    .ignoresSafeArea(.keyboard, edges: .bottom)
    .background { KeyboardInsetAnchor(observer: firstKeyboard).ignoresSafeArea() }
    .navigationBarTitleDisplayMode(.inline)
    .toolbarVisibility(.hidden, for: .tabBar)
    .toolbar {
      ToolbarItem(placement: .principal) {
        BotNavTitleView(context: headerCtx)
      }
      ToolbarItem(placement: .topBarTrailing) {
        BotNavTrailingActions(context: headerCtx)
      }
    }
    .measureMenuSafeTop($firstSafeTop)
    .task(id: host.id) {
      await HostPlugins.of(host).follow()
    }
    .task(id: firstPreparedKey(for: bot)) {
      await followFirstPrepared(for: bot)
    }
  }

  /// Things to ask for, on cards over the composer, while the chat is empty.
  private func starters(_ bot: BotView) -> some View {
    VStack(spacing: 8) {
      if isDefaultChat {
        starter(.pr, String(localized: "Go through the open pull requests"), for: bot)
        starter(.flask, String(localized: "Find out why CI is red"), for: bot)
        if let project = BotDisplay.firstPlace(of: bot) {
          starter(.folder, String(localized: "Get to know \(project)"), for: bot)
        }
      } else {
        StarterCard(icon: .taskDaily, text: String(localized: "See what’s on its plate")) {
          app.open(.botPanel(BotPanelRoute(hostId: host.id, botId: bot.id, tab: .tasks)))
        }
        starter(.calendar, String(localized: "Summarize this week’s changes"), for: bot)
      }
    }
    .padding(.horizontal, 16)
    .padding(.bottom, 12)
  }

  private func starter(_ icon: ImageResource, _ text: String, for bot: BotView) -> some View {
    StarterCard(icon: icon, text: text) { sendFirstMessage(bot: bot, text: text, includeAttachments: false) }
      .disabled(sendingFirst || !host.state.isConnected)
  }

  private func firstPreparedKey(for bot: BotView) -> String {
    "\(host.id)\n\(firstAgentId(for: bot))\n"
  }

  private func firstPreparedSession(for bot: BotView) -> SessionSummary? {
    let key = firstPreparedKey(for: bot)
    let agent = firstAgentId(for: bot)
    guard firstPreparedFor == key, let held = host.prepared, held.agentId == agent else { return nil }
    return held
  }

  private func followFirstPrepared(for bot: BotView) async {
    let agent = firstAgentId(for: bot)
    guard !agent.isEmpty else { return }
    let key = firstPreparedKey(for: bot)
    host.claimPrepared(key)
    defer { host.releasePrepared(key) }
    let updates = host.updates()
    if host.state.isConnected {
      await openFirstPrepared(agent: agent, key: key)
    }
    for await update in updates {
      if case .connected = update {
        await openFirstPrepared(agent: agent, key: key)
      }
    }
  }

  private func openFirstPrepared(agent: String, key: String) async {
    let opening = Task {
      try? await host.client.prepareSession(agentId: agent, projectPath: nil)
    }
    guard let summary = await opening.value else { return }
    guard let currentBot = bot, resolvedSessionId == nil,
      key == firstPreparedKey(for: currentBot), !Task.isCancelled
    else {
      if !host.preparedClaimedByOthers(key) { try? await host.client.discardSession(summary.id) }
      return
    }
    host.hold(prepared: summary, for: key)
    firstPreparedFor = key
  }

  private func firstAgentCommands(for bot: BotView) -> [SlashCommand] {
    let agent = firstAgentId(for: bot)
    if let preparedCommands = firstPreparedSession(for: bot)?.prepared?.commands, !preparedCommands.isEmpty {
      return preparedCommands
    }
    for existing in bot.allChats {
      guard let sid = existing.sessionId,
        let session = host.loadedThread(sid)?.session,
        session.agentId == agent,
        !session.commands.isEmpty
      else { continue }
      return session.commands
    }
    return []
  }

  private func firstCommands(for bot: BotView) -> [SlashCommand] {
    SlashQuery.botEmptyCommands(
      agentCommands: firstAgentCommands(for: bot),
      kettuCommands: HostPlugins.of(host).commands
    )
  }

  private func firstActiveSlash(commands: [SlashCommand]) -> SlashQuery? {
    guard host.state.isConnected, firstFocused, firstCard == nil, !commands.isEmpty else { return nil }
    return SlashQuery.nextPopoverState(
      from: firstSlashPopover,
      text: firstDraft,
      caret: firstCaret,
      commands: commands,
      completed: firstCompletedSlash
    ).slash
  }

  private func syncFirstSlashPopover(text: String, caret: Int, commands: [SlashCommand]) {
    let raw = SlashQuery.at(text, caret: caret)
    if !SlashQuery.keepsCompleted(text, completed: firstCompletedSlash, raw: raw) {
      firstCompletedSlash = nil
    }
    firstSlashPopover =
      SlashQuery.nextPopoverState(
        from: firstSlashPopover,
        text: text,
        caret: caret,
        commands: commands,
        completed: firstCompletedSlash
      ).state
  }

  private func pickFirstSlashCommand(_ command: SlashCommand, replacing slash: SlashQuery?) {
    let insertedStart: Int
    let next: (text: String, caret: Int)
    if let slash {
      insertedStart = slash.start
      next = slash.replaced(in: firstDraft, with: command.name)
    } else {
      let inserted = SlashQuery.insertCommand(command.name, in: firstDraft, at: firstCaret)
      insertedStart = max(0, inserted.caret - (command.name as NSString).length - 2)
      next = inserted
    }
    firstCompletedSlash = CompletedSlash(start: insertedStart, name: command.name)
    firstSlashPopover = SlashPopoverState(text: next.text, caret: next.caret, activeStart: nil)
    firstSlashHighlighted = 0
    firstDraft = next.text
    firstCaret = next.caret
    firstMoveCaret = next.caret
    firstFocused = true
  }

  private func startFirstCommand() {
    firstCard = nil
    let (text, at) = SlashQuery.insert(in: firstDraft, at: firstCaret)
    firstCompletedSlash = nil
    firstSlashHighlighted = 0
    firstSlashPopover = SlashPopoverState(
      text: text,
      caret: at,
      activeStart: SlashQuery.at(text, caret: at)?.start
    )
    firstDraft = text
    firstCaret = at
    firstMoveCaret = at
    firstFocused = true
  }

  private func firstComposerStack(_ bot: BotView, header: BotChatHeaderContext) -> some View {
    let commands = firstCommands(for: bot)
    let activeSlash = firstActiveSlash(commands: commands)
    let matches = activeSlash.map { SlashQuery.matching(commands, query: $0.query) } ?? []
    return VStack(spacing: 0) {
      if let activeSlash, !matches.isEmpty {
        SlashMenu(
          commands: matches,
          query: activeSlash.query,
          highlighted: min(firstSlashHighlighted, matches.count - 1),
          agentId: firstAgentId(for: bot)
        ) { command in
          pickFirstSlashCommand(command, replacing: activeSlash)
        }
        .padding(.horizontal, 8)
        .padding(.bottom, 8)
      }
      if let sendError {
        Text(verbatim: sendError)
          .font(Typography.facts)
          .foregroundStyle(Palette.danger)
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 18)
          .padding(.bottom, 6)
      }
      if let activeReq = activeWorkRequest {
        BotLiveWorkStrip(request: activeReq) { openActiveWork() }
          .padding(.horizontal, 12)
          .padding(.bottom, 7)
          .transition(.move(edge: .bottom).combined(with: .opacity))
      }
      firstMessageComposer(
        bot,
        header: header,
        commands: commands,
        activeSlash: activeSlash,
        slashMatches: matches
      )
      .zIndex(1)
    }
    .animation(.easeOut(duration: 0.22), value: activeWorkRequest?.id)
    .coordinateSpace(.named(ComposerCard.space))
    .onGeometryChange(for: CGRect.self) {
      $0.frame(in: .global)
    } action: { frame in
      if GeometrySafety.rectChangedMeaningfully(from: firstComposerArea, to: frame) {
        firstComposerArea = frame
      }
    }
    .overlay(alignment: .bottom) { firstCardLayer(bot, header: header) }
    .keyboardAway(while: firstCard == .model, focused: $firstFocused)
  }

  private func insertFirstPastedText(_ pasted: String) {
    let draft = firstDraft as NSString
    let at = min(max(0, firstCaret), draft.length)
    let next = draft.replacingCharacters(in: NSRange(location: at, length: 0), with: pasted)
    let nextCaret = at + (pasted as NSString).length
    firstDraft = next
    firstCaret = nextCaret
    firstMoveCaret = nextCaret
  }

  private func handleFirstComposerKey(_ key: UIKeyboardHIDUsage, for bot: BotView) -> Bool {
    let currentCommands = firstCommands(for: bot)
    let currentSlash = firstActiveSlash(commands: currentCommands)
    let currentMatches = currentSlash.map { SlashQuery.matching(currentCommands, query: $0.query) } ?? []
    guard !currentMatches.isEmpty else { return false }
    switch key {
    case .keyboardUpArrow:
      firstSlashHighlighted = max(0, min(firstSlashHighlighted, currentMatches.count - 1) - 1)
    case .keyboardDownArrow:
      firstSlashHighlighted = min(currentMatches.count - 1, firstSlashHighlighted + 1)
    case .keyboardReturnOrEnter, .keyboardTab:
      pickFirstSlashCommand(
        currentMatches[min(firstSlashHighlighted, currentMatches.count - 1)],
        replacing: currentSlash
      )
    default: return false
    }
    return true
  }

  private func firstMessageComposer(
    _ bot: BotView,
    header: BotChatHeaderContext,
    commands: [SlashCommand],
    activeSlash: SlashQuery?,
    slashMatches: [SlashCommand]
  ) -> some View {
    let connected = host.state.isConnected
    let trimmed = firstDraft.trimmingCharacters(in: .whitespacesAndNewlines)
    let attachments = activeFirstAttachments
    let hasAttachments = !(attachments?.isEmpty ?? true)
    let attachmentsReady = attachments?.isReady ?? true
    let canSend = (!trimmed.isEmpty || hasAttachments) && attachmentsReady && !sendingFirst && connected
    let placeholderText: LocalizedStringResource =
      "Message \(bot.name)…"
    let agentId = firstAgentId(for: bot)
    let options = firstOptions(for: bot)
    let modeOption = options.first { $0.category == .mode }

    // No row under the box: the header already says where the Bot is and what it does.
    return ComposerTray(dimmed: !connected, folded: true) {
      VStack(alignment: .leading, spacing: 10) {
        if let attachments, AttachmentTray.shows(attachments) {
          AttachmentTray(
            attachments: attachments,
            pasteAsText: insertFirstPastedText
          )
          .padding(.horizontal, 8)
        }
        Group {
          if connected {
            PlainTextEditor(
              placeholder: placeholderText,
              text: $firstDraft,
              lines: 2...6,
              isFocused: $firstFocused,
              onKey: { handleFirstComposerKey($0, for: bot) },
              style: .callout,
              references: SlashQuery.committedTokens(in: firstDraft, commands: commands, active: activeSlash),
              tinted: slashMatches.isEmpty ? nil : activeSlash?.range,
              caret: $firstCaret,
              moveCaret: $firstMoveCaret,
              onPaste: { text in
                (text as NSString).length > Self.pastedTextChars
                  && (activeFirstAttachments?.attachPastedText(text) ?? false)
              },
              returnToSend: returnToSend,
              canSubmit: canSend,
              onSubmit: { sendFirstMessage(bot: bot, text: trimmed) }
            )
            .onChange(of: firstDraft) { firstSlashHighlighted = 0 }
            .onChange(of: SlashTriggerInput(text: firstDraft, caret: firstCaret)) { _, input in
              syncFirstSlashPopover(text: input.text, caret: input.caret, commands: firstCommands(for: bot))
            }
          } else {
            Text("\(host.displayName) is offline")
              .font(.callout)
              .foregroundStyle(Palette.faint)
              .lineLimit(2, reservesSpace: true)
              .frame(maxWidth: .infinity, alignment: .leading)
          }
        }
        .padding(.horizontal, 8)

        HStack(spacing: 6) {
          AttachMenu(
            attachments: attachments,
            commands: commands,
            addCommand: { pickFirstSlashCommand($0, replacing: activeSlash) },
            choosePhotos: { firstChoosingPhotos = true },
            takePhoto: { firstTakingPhoto = true },
            chooseFiles: { firstChoosingFiles = true },
            command: commands.isEmpty ? nil : { startFirstCommand() },
            quickDispatch: header.onQuickDispatch
          )
          .layoutPriority(3)
          .disabled(!connected)
          .opacity(connected ? 1 : 0.38)

          if let modeOption {
            Button {
              toggleFirstCard(.mode, for: bot)
            } label: {
              ViewThatFits(in: .horizontal) {
                ModeChipLabel(mode: modeOption)
                ModeChipLabel(mode: modeOption, compact: true)
              }
            }
            .buttonStyle(ComposerChipStyle(filled: true, open: firstCard == .mode))
            .layoutPriority(1)
            .disabled(!connected)
            .opacity(connected ? 1 : 0.38)
            .accessibilityLabel(Text("Mode, \(modeOption.valueName)"))
          }

          Spacer(minLength: 0)

          Button {
            toggleFirstCard(.model, for: bot)
          } label: {
            ModelChipLabel(
              agentId: agentId,
              options: options,
              fallback: host.agentName(agentId),
              online: connected
            )
          }
          .buttonStyle(ComposerChipStyle(open: firstCard == .model, inset: 10))
          .layoutPriority(2)
          .disabled(!connected)
          .opacity(connected ? 1 : 0.38)
          .accessibilityLabel(ComposerOptions.modelLabel(options, fallback: host.agentName(agentId)))

          Button {
            sendFirstMessage(bot: bot, text: trimmed)
          } label: {
            if sendingFirst {
              DotMatrix(phase: .chase, size: 16, tint: Palette.primaryInk)
                .frame(width: 34, height: 34)
            } else {
              SendFace(face: canSend ? .send : .idle)
            }
          }
          .buttonStyle(.plain)
          .disabled(!canSend)
          .opacity(connected ? 1 : 0.38)
          .accessibilityLabel("Send")
        }
        .onGeometryChange(for: CGFloat?.self) {
          let frame = $0.frame(in: .named(ComposerCard.space))
          return GeometrySafety.isValidRect(frame) ? frame.minY : nil
        } action: { top in
          guard let top, GeometrySafety.valueChangedMeaningfully(from: firstControlTop, to: top) else { return }
          firstControlTop = top
        }
      }
    } row: {
      EmptyView()
    }
  }

  private func firstCardLayer(_ bot: BotView, header: BotChatHeaderContext) -> some View {
    let bounds = GeometrySafety.overlayVerticalBounds(area: firstComposerArea, controlTop: firstControlTop)
    let above = bounds.above
    let bottom = bounds.bottom
    let room = FloatingMenuLayout.maxHeightAbove(anchorY: bounds.anchorY, containerTop: firstSafeTop)
    let areaWidth = GeometrySafety.isValidRect(firstComposerArea) ? firstComposerArea.width : 0
    let modelMenuMaxWidth = CGFloat(
      SessionViewportLayout.floatingCardWidth(
        preferred: Double(ModelMenuScrim.cardWidth),
        containerWidth: Double(areaWidth),
        horizontalMargin: 12
      )
    )
    let modeMenuLeading = CGFloat(
      SessionViewportLayout.modeMenuLeadingPadding(
        containerWidth: Double(areaWidth)
      )
    )
    let agentId = firstAgentId(for: bot)
    let options = firstOptions(for: bot)
    return ZStack(alignment: firstCard == .mode ? .bottomLeading : .bottomTrailing) {
      if firstCard == .model {
        ModelMenuScrim()
          .frame(height: above)
          .frame(maxHeight: .infinity, alignment: .top)
          .transition(.opacity)
      }
      if firstCard != nil {
        Color.clear
          .contentShape(Rectangle())
          .onTapGesture(perform: closeFirstCard)
          .accessibilityHidden(true)
      }
      if firstCard == .model {
        ModelMenu(
          agentId: agentId,
          host: host,
          options: options,
          running: false,
          set: { optionId, value in
            setFirstModelOption(optionId, value: value, for: bot)
          },
          switchTo: { picked in
            switchFirstAgent(picked, for: bot)
          },
          agentTitle: "Agent",
          agentNote: nil,
          close: closeFirstCard,
          maxHeight: room
        )
        .frame(maxWidth: modelMenuMaxWidth)
        .padding(.horizontal, 12)
        .padding(.bottom, bottom)
        .transition(firstCardTransition(anchor: .bottomTrailing, scale: 0.96))
      } else if firstCard == .mode, let mode = options.first(where: { $0.category == .mode }) {
        let ceiling = header.chatCeiling
        let isOutsideCapped = header.isOutsideGroup && ceiling != .full
        let modeDisabled: ((String) -> Bool)? =
          ceiling != .full
          ? { !BotPermissionMode.isAllowed(agentId: agentId, mode: $0, ceiling: ceiling) }
          : nil
        let footerNote =
          isOutsideCapped
          ? String(
            localized:
              "Outside group chats are capped at \(BotV2Labels.grantLevelTitle(ceiling)); higher modes are locked.")
          : String(
            localized:
              "Applies to this Bot's chat in its workspace; work sessions dispatched to projects stay within Access."
          )
        let footerActionTitle =
          isOutsideCapped ? String(localized: "Settings › Triggers") : String(localized: "Settings › Access")
        ModeMenu(
          option: mode,
          running: false,
          maxHeight: room,
          isDisabled: modeDisabled,
          footerNote: footerNote,
          footerActionTitle: footerActionTitle,
          onFooterAction: {
            closeFirstCard()
            if isOutsideCapped {
              header.onOpenEntries()
            } else {
              header.onOpenProjects()
            }
          }
        ) { value in
          setFirstModelOption(mode.id, value: .string(value), for: bot)
          closeFirstCard()
        }
        .padding(.leading, modeMenuLeading)
        .padding(.trailing, 12)
        .padding(.bottom, bottom)
        .transition(firstCardTransition(anchor: .bottomLeading))
      }
    }
    .frame(height: bounds.totalHeight, alignment: .bottom)
    .frame(maxWidth: .infinity)
  }

  private func firstCardTransition(anchor: UnitPoint, scale: CGFloat = 0.9) -> AnyTransition {
    reduceMotion ? .opacity : .scale(scale: scale, anchor: anchor).combined(with: .opacity)
  }

  private func firstCardAnimation(opening: Bool) -> Animation {
    if reduceMotion { return .easeOut(duration: 0.15) }
    return opening ? .spring(response: 0.3, dampingFraction: 0.82) : .easeOut(duration: 0.15)
  }

  private func toggleFirstCard(_ next: FirstCard, for bot: BotView) {
    let opening = firstCard != next
    if opening {
      let agentId = firstAgentId(for: bot)
      if host.agentOptions.first(where: { $0.agentId == agentId }) == nil {
        Task { await host.refreshAgentOptions() }
      }
    }
    withAnimation(firstCardAnimation(opening: opening)) {
      firstCard = opening ? next : nil
    }
  }

  private func closeFirstCard() {
    withAnimation(firstCardAnimation(opening: false)) {
      firstCard = nil
    }
  }

  private func activeBotModel(for bot: BotView) -> PendingBotModel {
    pendingModel ?? PendingBotModel(agentId: bot.agentId, model: bot.model, effort: bot.effort, mode: nil)
  }

  private func firstAgentId(for bot: BotView) -> String {
    activeBotModel(for: bot).agentId
  }

  private func firstOptions(for bot: BotView) -> [ConfigOption] {
    let active = activeBotModel(for: bot)
    guard let entry = host.agentOptions.first(where: { $0.agentId == active.agentId }) else { return [] }
    var picks: [String: ConfigValue] = [:]
    let modelOption = entry.config.first { $0.category == .model && !$0.isBoolean }
    if let model = active.model, !model.isEmpty, let modelOption {
      picks[modelOption.id] = .string(model)
    }
    let selectedModel =
      active.model.flatMap { $0.isEmpty ? nil : $0 }
      ?? modelOption?.stringValue
    let effortOption = entry.effortOption(for: selectedModel)
    if let effort = active.effort, !effort.isEmpty, let effortOption {
      picks[effortOption.id] = .string(effort)
      if let baseEffort = entry.config.first(where: { $0.category == .thoughtLevel && !$0.isBoolean }) {
        picks[baseEffort.id] = .string(effort)
      }
    }
    if let modeOption = entry.config.first(where: { $0.category == .mode && !$0.isBoolean }) {
      let choices = modeOption.choices ?? []
      let ceiling = bot.chatCeiling(for: chat)
      let pickedMode: String? = {
        if let m = active.mode, !m.isEmpty,
          choices.contains(where: { $0.value == m }),
          BotPermissionMode.isAllowed(agentId: active.agentId, mode: m, ceiling: ceiling)
        {
          return m
        }
        return BotPermissionMode.defaultMode(choices: choices, level: bot.effectiveChatLevel(for: chat))
      }()
      if let pickedMode {
        picks[modeOption.id] = .string(pickedMode)
      }
    }
    return entry.startConfig(picks: picks).filter { option in
      option.category == .mode
        || option.category == .model
        || (option.category == .thoughtLevel && !option.isBoolean)
    }
  }

  private func setFirstModelOption(_ optionId: String, value: ConfigValue, for bot: BotView) {
    guard case .string(let stringValue) = value else { return }
    let options = firstOptions(for: bot)
    guard let option = options.first(where: { $0.id == optionId }) else { return }
    let active = activeBotModel(for: bot)
    switch option.category {
    case .mode:
      let ceiling = bot.chatCeiling(for: chat)
      guard BotPermissionMode.isAllowed(agentId: active.agentId, mode: stringValue, ceiling: ceiling) else {
        return
      }
      pendingModel = PendingBotModel(
        agentId: active.agentId, model: active.model, effort: active.effort, mode: stringValue)
    case .model:
      guard active.model != stringValue else { return }
      let entry = host.agentOptions.first { $0.agentId == active.agentId }
      let nextEffortOption = entry?.effortOption(for: stringValue)
      let keepEffort: Bool
      if entry?.hasNoLevels(for: stringValue) == true {
        // 目标模型已知不支持思考等级，切模型时同步清空原 effort 配置。
        keepEffort = false
      } else if let effort = active.effort, !effort.isEmpty {
        keepEffort = nextEffortOption?.takes(.string(effort)) ?? true
      } else {
        keepEffort = true
      }
      let nextEffort = keepEffort ? active.effort : nil
      pendingModel = PendingBotModel(
        agentId: active.agentId, model: stringValue, effort: nextEffort, mode: active.mode)
    case .thoughtLevel:
      guard active.effort != stringValue else { return }
      pendingModel = PendingBotModel(
        agentId: active.agentId, model: active.model, effort: stringValue, mode: active.mode)
    default:
      break
    }
  }

  private func switchFirstAgent(_ picked: String, for bot: BotView) {
    let active = activeBotModel(for: bot)
    guard active.agentId != picked else { return }
    if host.agentOptions.first(where: { $0.agentId == picked }) == nil {
      Task { await host.refreshAgentOptions() }
    }
    pendingModel = PendingBotModel(agentId: picked, model: nil, effort: nil, mode: nil)
  }

  private func openActiveWork() {
    if let req = activeWorkRequest, let sid = req.sessionId {
      let targetHost = req.targetHostId.flatMap { app.host($0) } ?? (req.targetHostId == nil ? host : nil)
      if let targetHost {
        app.open(SessionRef(hostId: targetHost.id, sessionId: sid), regular: splitCanDockColumns)
        return
      }
    }
    app.open(.botPanel(BotPanelRoute(hostId: host.id, botId: botId, tab: .tasks)))
  }

  private func sendFirstMessage(bot: BotView, text: String, includeAttachments: Bool = true) {
    let target = BotFirstMessageTarget(hostId: host.id, botId: bot.id, chatId: chat?.id ?? currentChatId)
    guard !firstSendState.isSending(for: target) else { return }
    let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
    let attachments = activeFirstAttachments
    let shouldTakeAttachments =
      includeAttachments && (attachments?.isReady ?? false) && !(attachments?.isEmpty ?? true)
    let taken = shouldTakeAttachments ? (attachments?.take() ?? .empty) : .empty
    let attachmentBlocks = taken.content
    guard !trimmed.isEmpty || !attachmentBlocks.isEmpty else { return }
    guard let token = firstSendState.beginSend(for: target) else {
      if shouldTakeAttachments {
        attachments?.putBack(taken)
      }
      return
    }

    let content: [UserContent]? =
      attachmentBlocks.isEmpty
      ? nil
      : (trimmed.isEmpty ? [] : [.text(trimmed)]) + attachmentBlocks
    let previousDraft = firstDraft
    if includeAttachments {
      firstDraft = ""
      firstCaret = 0
      firstMoveCaret = nil
      firstSlashHighlighted = 0
      firstSlashPopover = SlashPopoverState()
      firstCompletedSlash = nil
    }
    let chosenStart = pendingModel.map {
      BotChatStart(agentId: $0.agentId, model: $0.model, effort: $0.effort, mode: $0.mode)
    }
    let isMainRoute = isDefaultChat && target.chatId == "main"
    let requestHost = host
    Task {
      do {
        let result: BotSendMainResult
        if isMainRoute {
          result = try await requestHost.sendBotMain(
            botId: target.botId, text: trimmed, content: content, start: chosenStart)
        } else {
          result = try await requestHost.sendBotChat(
            botId: target.botId, chatId: target.chatId, text: trimmed, content: content, start: chosenStart)
        }
        firstSendState.completeSend(token, sessionId: result.sessionId)
      } catch {
        let errorMessage = requestHost.words(for: error)
        if firstSendState.failSend(token, message: errorMessage) {
          if includeAttachments && firstDraft.isEmpty {
            firstDraft = previousDraft
            let restoredEnd = (previousDraft as NSString).length
            firstCaret = restoredEnd
            firstMoveCaret = restoredEnd
          }
          if shouldTakeAttachments {
            if attachments === activeFirstAttachments {
              attachments?.putBack(taken)
            } else if !taken.records.isEmpty {
              requestHost.removeAttachments(taken.records)
            }
          }
        } else if !taken.records.isEmpty {
          requestHost.removeAttachments(taken.records)
        }
      }
    }
  }
}

// MARK: - 共享 Bot 对话头部上下文与停靠栏组件

/// What a Bot's chat hands to the session screen and its composer.
struct BotChatHeaderContext {
  let bot: BotView
  let host: HostModel
  var chatCeiling: BotGrantLevel = .full
  var isOutsideGroup = false
  let activeWorkRequest: BotRequest?
  var hasNewElsewhere = false
  /// The chats button's menu.
  let chats: () -> [PopItem]
  let onOpenAbout: () -> Void
  let onQuickDispatch: () -> Void
  let onOpenProjects: () -> Void
  let onOpenEntries: () -> Void
  let onOpenActiveWork: () -> Void
}

/// One thing to ask a Bot for, on a card over the composer (`.sug span`).
private struct StarterCard: View {
  let icon: ImageResource
  let text: String
  let action: () -> Void

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
    Button(action: action) {
      HStack(spacing: 11) {
        Image(icon: icon).font(Typography.icon(19)).foregroundStyle(Palette.iconInk).frame(width: 20)
        Text(verbatim: text).font(Typography.scaled(15.5, relativeTo: .callout)).foregroundStyle(Palette.ink)
          .multilineTextAlignment(.leading)
        Spacer(minLength: 0)
      }
      .padding(.horizontal, 14)
      .padding(.vertical, 12)
      .frame(minHeight: 47)
      .background(Palette.app, in: shape)
      .overlay(shape.strokeBorder(Palette.lineStrong, lineWidth: 0.5))
      .contentShape(shape)
    }
    .buttonStyle(.plain)
  }
}

/// 输入框上方 1 行轻浮实时任务条（点击直达正在执行的工作会话）。
struct BotLiveWorkStrip: View {
  let request: BotRequest
  let action: () -> Void

  var body: some View {
    let label: String = {
      if !request.projectName.isEmpty && !request.title.isEmpty {
        return "\(request.projectName) · \(request.title)"
      }
      return request.title.isEmpty ? request.projectName : request.title
    }()

    Button(action: action) {
      HStack(spacing: 7) {
        DotMatrix(phase: .chase, size: 10, tint: Palette.att)
        Text(verbatim: label)
          .lineLimit(1)
          .frame(maxWidth: .infinity, alignment: .leading)
        HStack(spacing: 2) {
          Text("View")
          Image(icon: .chevronRight).font(Typography.icon(10.5, .semibold))
        }
        .fontWeight(.semibold)
        .fixedSize()
      }
      .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
      .foregroundStyle(Palette.att)
      .padding(.horizontal, 12)
      .padding(.vertical, 7.5)
      .background(Palette.attTint, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
      .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).strokeBorder(Palette.attRing, lineWidth: 0.5))
      .contentShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
    }
    .buttonStyle(.plain)
  }
}

// MARK: - 拇指区液态玻璃审批停靠栏

/// 待审批的 `bot_work` 工作项模型（审批目标为 Home Host 的 Bot 对话，而非只读的 `workSessionId`）。
struct WaitingBotWork: Identifiable {
  let id: String
  var botId: String = ""
  var botName: String = ""
  let request: BotRequest?
  /// Bot 所属宿主机：读取 `sessions.requests` 与提交 `permissions.respond` 必须发往此主机。
  let homeHost: HostModel
  /// 承接 `bot_work_request` 的 Bot 对话会话 ID（绝非只读工作会话 ID）。
  let approvalSessionId: String?
  /// 上报卡片在 Bot 对话中的 `bot_work_request` 条目 ID（用于多并发上报精确匹配）。
  let approvalEntryId: String?
  /// 承接审批的 Bot 对话 ID（用于「查看并审批」跳转）。
  let approvalChatId: String
  /// 只读工作会话所在的目标主机（仅用于「打开会话」查看）。
  let targetHost: HostModel?
  /// 只读工作会话 ID（仅用于「打开会话」查看，严禁用于审批）。
  let sessionId: String?
  let summary: SessionSummary?
  let title: String
  let projectName: String
  let hostName: String
  let sourceKind: BotRequestSourceKind
  let sourceLabel: String?
  let updatedAt: Double
}

struct BotWorkApprovalDock: View {
  let items: [WaitingBotWork]
  @Binding var selectedId: String?
  let asks: PendingAsks
  /// 打开承接该上报请求的 Bot 对话页进行完整审批。
  let onOpenApprovalChat: (WaitingBotWork) -> Void
  /// 只读打开底层工作会话查看进度。
  let onOpenSession: (HostModel, String) -> Void
  let onReplyInstead: () -> Void

  private var currentIndex: Int {
    guard let selectedId, let idx = items.firstIndex(where: { $0.id == selectedId }) else { return 0 }
    return idx
  }

  private var current: WaitingBotWork? {
    items.indices.contains(currentIndex) ? items[currentIndex] : items.first
  }

  var body: some View {
    if let item = current {
      let ask = item.approvalSessionId.flatMap {
        asks.ask(item.homeHost, $0, entryId: item.approvalEntryId)
      }
      let answerer = item.approvalSessionId.map {
        asks.answerer(item.homeHost, $0, entryId: item.approvalEntryId)
      }
      let failure = item.approvalSessionId.flatMap {
        asks.failure(item.homeHost, $0, entryId: item.approvalEntryId)
      }
      let answers = (ask != nil && answerer != nil) ? (ask?.answers(answerer!) ?? []) : []
      let approve = answers.first { $0.role == .main }
      let reject = answers.first { $0.role == .decline }
      let shape = RoundedRectangle(cornerRadius: 28, style: .continuous)

      VStack(alignment: .leading, spacing: 10) {
        HStack(spacing: 7) {
          WaitDot(size: 7, still: false).frame(width: 14, height: 14)
          Text(verbatim: headerLine(item))
            .font(Typography.scaled(13, .semibold, relativeTo: .footnote))
            .foregroundStyle(Palette.att)
            .lineLimit(1)
            .frame(maxWidth: .infinity, alignment: .leading)

          if item.sourceKind.isExternal {
            BotSourceBadge(kind: item.sourceKind, label: item.sourceLabel, compact: true)
          }
          if items.count > 1 {
            DockPager(index: currentIndex, count: items.count) { delta in
              let next = (currentIndex + delta + items.count) % items.count
              selectedId = items[next].id
            }
          }
        }
        .padding(.horizontal, 4)

        VStack(alignment: .leading, spacing: 4) {
          if let ask {
            ask.headline(computer: item.hostName, folder: item.summary?.projectPath, mono: 13)
              .font(Typography.scaled(13.5, .medium, relativeTo: .footnote))
              .foregroundStyle(Palette.ink)
              .lineLimit(2)
            if !item.title.isEmpty {
              Text(verbatim: item.title)
                .font(Typography.scaled(12, relativeTo: .caption))
                .foregroundStyle(Palette.ink3)
                .lineLimit(1)
            }
          } else {
            Text(verbatim: item.title)
              .font(Typography.scaled(13.5, .medium, relativeTo: .footnote))
              .foregroundStyle(Palette.ink)
              .lineLimit(2)
          }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Palette.codeBlock, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).strokeBorder(Palette.line, lineWidth: 0.5))

        if let failure {
          Banner(tone: .bad, icon: .alert) {
            Text(verbatim: failure).fixedSize(horizontal: false, vertical: true)
          }
          .transition(.opacity)
        }

        if let approve {
          Button(action: approve.action) {
            Label {
              approve.title
            } icon: {
              Image(icon: approve.icon)
            }
          }
          .buttonStyle(.dock(.primary))
          .disabled(!item.homeHost.state.isConnected)
        } else if !item.botId.isEmpty {
          Button {
            onOpenApprovalChat(item)
          } label: {
            Label("Review & approve", image: .external)
          }
          .buttonStyle(.dock(.primary))
        }

        HStack(spacing: 8) {
          if let reject {
            Button(action: reject.action) {
              Label("Decline", image: .close)
            }
            .buttonStyle(.secondary(.regular, fill: true))
            .disabled(!item.homeHost.state.isConnected)
          }
          if let targetHost = item.targetHost, let sessionId = item.sessionId {
            Button {
              onOpenSession(targetHost, sessionId)
            } label: {
              Label("Open session", image: .external)
            }
            .buttonStyle(.quiet(.regular, fill: true))
          }
        }

        HStack(spacing: 8) {
          Text("Approvals stay inside Kettu")
            .font(Typography.scaled(11.5, relativeTo: .caption2))
            .foregroundStyle(Palette.ink3)
            .lineLimit(1)
          Spacer(minLength: 4)
          Button(action: onReplyInstead) {
            Text("Message Bot")
              .font(Typography.scaled(11.5, .semibold, relativeTo: .caption2))
              .foregroundStyle(Palette.primaryInk)
          }
          .buttonStyle(.plain)
        }
        .padding(.horizontal, 4)
        .padding(.top, 6)
        .overlay(alignment: .top) { Rectangle().fill(Palette.lineSubtle).frame(height: 0.5) }
      }
      .padding(.horizontal, 12)
      .padding(.top, 14)
      .padding(.bottom, 12)
      .kettuGlass(in: shape, fallback: .tray)
      .overlay(shape.strokeBorder(Palette.attRing, lineWidth: 1))
      .animation(.easeOut(duration: 0.2), value: failure)
    }
  }

  private func headerLine(_ item: WaitingBotWork) -> String {
    var parts = [String(localized: "Needs approval")]
    if !item.hostName.isEmpty { parts.append(item.hostName) }
    if !item.projectName.isEmpty { parts.append(item.projectName) }
    return parts.joined(separator: " · ")
  }
}
