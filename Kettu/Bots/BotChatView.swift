import KettuKit
import SwiftUI

/// 指向指定 Home Host 上某个 Bot 的导航标识符（统一推入方案 C 的 `BotPage`）。
struct BotRef: Hashable, Codable {
  var hostId: String
  var botId: String
}

/// Bot 单条对话页（平权对话 + 动态 Default，支持并行对话、外部渠道私聊/群对话与新建空白对话）：
/// - 干净顶栏：直接显示当前对话真实标题与 `<Bot> · <Host>`，右侧菜单支持重命名 / 设为默认 / 归档 / 永久删除，右滑边缘返回 `BotPage`。
/// - 顶部状态条：主电脑离线提示 / Bot 暂停横幅（带一键恢复与查看拦下来电）。
/// - 托盘复用原生 Permission Mode 权限选择器（外部群聊按入口上限置灰锁定）与 Agent/模型/推理选择器。
/// - 底部浮现待审批工作停靠栏（`BotWorkApprovalDock`）。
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
  @Environment(\.dismiss) private var dismiss
  @Environment(\.horizontalSizeClass) private var sizeClass
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @AppStorage(ComposerPreferences.returnToSendKey) private var returnToSend = false

  @State private var asks = PendingAsks()
  @State private var selectedWaitingId: String?
  @State private var messageInstead = false
  @State private var firstDraft = ""
  @State private var sendingFirst = false
  @State private var sendError: String?
  @State private var activeSessionId: String?
  @State private var firstFocused = false
  @State private var firstCard: FirstCard?
  @State private var firstComposerArea: CGRect = .zero
  @State private var firstControlTop: CGFloat = 0
  @State private var firstSafeTop: CGFloat?
  @State private var firstKeyboard = KeyboardInsetObserver()
  @State private var pendingModel: PendingBotModel?
  @State private var showPausedCalls = false
  @State private var didApplyQuote = false
  @State private var renameTarget: BotChat?
  @State private var renameDraft = ""
  @State private var deleteTarget: BotChat?

  private var bot: BotView? { host.bot(botId) }

  private var chat: BotChat? {
    guard let bot else { return nil }
    return bot.chat(id: chatId) ?? bot.defaultChat ?? bot.allChats.first
  }

  private var isDefaultChat: Bool {
    guard let bot else { return false }
    if let chat { return bot.isDefaultChat(chat) }
    return chatId == (bot.defaultChat?.id ?? "main")
  }

  private var resolvedSessionId: String? {
    if let sid = chat?.sessionId, !sid.isEmpty { return sid }
    if isDefaultChat, let mainId = bot?.mainSessionId, !mainId.isEmpty { return mainId }
    return activeSessionId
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
    if let chTitle = chat.channel?.chatTitle, !chTitle.isEmpty {
      return chTitle
    }
    if !chat.title.isEmpty { return chat.title }
    if let sid = chat.sessionId, let t = host.summary(sid)?.title, !t.isEmpty {
      return t
    }
    return String(localized: "New chat")
  }

  private var chatTitle: String {
    guard let bot else { return String(localized: "Chat") }
    if let chat {
      if let chTitle = chat.channel?.chatTitle, !chTitle.isEmpty {
        return chTitle
      }
      if !chat.title.isEmpty { return chat.title }
    }
    if let sid = resolvedSessionId, let t = host.summary(sid)?.title, !t.isEmpty {
      return t
    }
    return isSoleEmptyChat ? bot.name : String(localized: "New chat")
  }

  private var activeWorkRequest: BotRequest? {
    guard let bot else { return nil }
    return host.requests(forBot: bot.id)
      .filter { $0.archivedAt == nil && ($0.status == .running || $0.status == .queued || $0.status == .received) }
      .sorted { $0.updatedAt > $1.updatedAt }
      .first
  }

  /// 收集当前 Bot 下全部待审批工作项。
  private var waitingWorkItems: [WaitingBotWork] {
    guard let bot else { return [] }
    var seen: Set<String> = []
    var out: [WaitingBotWork] = []

    let botRequests = host.requests(forBot: bot.id).filter { $0.archivedAt == nil }
    for req in botRequests where req.status == .waitingUser {
      let targetHost = req.targetHostId.flatMap { app.host($0) } ?? (req.targetHostId == nil ? host : nil)
      let key = req.sessionId ?? "req/\(req.id)"
      guard seen.insert(key).inserted else { continue }
      let summary = req.sessionId.flatMap { targetHost?.summary($0) }
      out.append(
        WaitingBotWork(
          id: key,
          botName: bot.name,
          request: req,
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
          updatedAt: max(req.updatedAt, summary?.updatedAt ?? 0)
        )
      )
    }

    for candidateHost in app.hosts {
      for summary in candidateHost.summaries.values
      where summary.archivedAt == nil && summary.origin == .botWork && summary.bot?.botId == bot.id && summary.waits {
        guard seen.insert(summary.id).inserted else { continue }
        let matchedReq = botRequests.first { $0.sessionId == summary.id || $0.id == summary.bot?.requestId }
        out.append(
          WaitingBotWork(
            id: summary.id,
            botName: bot.name,
            request: matchedReq,
            targetHost: candidateHost,
            sessionId: summary.id,
            summary: summary,
            title: matchedReq?.title.isEmpty == false ? (matchedReq?.title ?? summary.shownTitle) : summary.shownTitle,
            projectName: candidateHost.projectName(summary.projectPath),
            hostName: candidateHost.displayName,
            sourceKind: matchedReq?.source.kind ?? summary.bot?.sourceKind ?? .main,
            sourceLabel: matchedReq?.source.badgeLabel ?? candidateHost.botSourceLabel(for: summary),
            updatedAt: summary.updatedAt
          )
        )
      }
    }

    return out.sorted { $0.updatedAt > $1.updatedAt }
  }

  private var askSources: [AskSource] {
    waitingWorkItems.compactMap { item in
      guard let targetHost = item.targetHost, let sessionId = item.sessionId else { return nil }
      return AskSource(host: targetHost, sessionId: sessionId, changedAt: item.updatedAt)
    }
  }

  private var shouldShowApprovalDock: Bool {
    !waitingWorkItems.isEmpty && !messageInstead
  }

  var body: some View {
    Group {
      if let bot {
        let headerCtx = makeHeaderContext(bot: bot)
        if let sessionId = resolvedSessionId {
          SessionScreen(
            model: host.session(sessionId),
            botHeader: headerCtx,
            botApprovalDock: shouldShowApprovalDock ? AnyView(approvalDock) : nil
          )
          .safeAreaInset(edge: .top, spacing: 0) {
            statusBannerOverlay(bot)
          }
          .onAppear {
            applyQuoteIfNeeded(sessionId: sessionId)
          }
        } else {
          emptyChatView(bot)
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
    .sheet(isPresented: $showPausedCalls) {
      if let bot { BotPausedCallsSheet(bot: bot) }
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
          "This permanently deletes all messages in this chat and cannot be undone. \(bot.name)'s memory, space, grants and running work sessions are not affected."
        )
      }
    }
    .task(id: asks.key(askSources)) {
      await asks.refresh(askSources)
    }
    .onAppear {
      if let draftQuote, !didApplyQuote, resolvedSessionId == nil {
        firstDraft = draftQuote
        didApplyQuote = true
        firstFocused = true
      }
    }
    .onChange(of: resolvedSessionId) { _, sid in
      if sid != nil { firstCard = nil }
    }
    .trackBotVisibility(host: host, botId: botId, chatSessionId: resolvedSessionId)
    .onChange(of: waitingWorkItems.map(\.id)) { old, new in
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
      pendingModel = nil
      firstCard = nil
    }
  }

  private func makeHeaderContext(bot: BotView) -> BotChatHeaderContext {
    let resolvedChat = chat
    let level = bot.effectiveChatLevel(for: resolvedChat)
    let ceiling = bot.chatCeiling(for: resolvedChat)
    let isOutside = resolvedChat?.isOutsideGroup == true
    let canSetDefault = resolvedChat.map { $0.isDefaultCandidate && !bot.isDefaultChat($0) } ?? false
    return BotChatHeaderContext(
      bot: bot,
      host: host,
      chat: resolvedChat,
      chatTitle: chatTitle,
      chatLevel: level,
      chatCeiling: ceiling,
      isDefaultChat: isDefaultChat,
      isOutsideGroup: isOutside,
      isEmptyChat: resolvedSessionId == nil,
      canSetDefault: canSetDefault,
      channels: BotDisplay.activeChannels(for: bot, allChannels: host.botChannels),
      activeBadgeCount: max(
        bot.activeCount, waitingWorkItems.count + (bot.channelReplies?.count ?? 0) + (bot.grantAsks?.count ?? 0)),
      waitingCount: waitingWorkItems.count + (bot.channelReplies?.count ?? 0) + (bot.grantAsks?.count ?? 0),
      activeWorkRequest: activeWorkRequest,
      onOpenInfo: {
        app.open(.botPanel(BotPanelRoute(hostId: host.id, botId: bot.id, tab: .tasks)))
      },
      onQuickDispatch: {
        app.open(.botPanel(BotPanelRoute(hostId: host.id, botId: bot.id, tab: .tasks)))
      },
      onOpenProjects: {
        app.open(.botSettings(BotSettingsRoute(hostId: host.id, botId: bot.id, tab: .resources)))
      },
      onOpenEntries: {
        app.open(.botSettings(BotSettingsRoute(hostId: host.id, botId: bot.id, tab: .entries)))
      },
      onOpenActiveWork: { openActiveWork() },
      onTogglePause: { host.setBotPaused(bot.id, paused: !bot.paused) },
      onArchiveDone: { Task { await host.archiveDoneBotRequests(bot.id) } },
      onEditBot: {
        app.open(.botSettings(BotSettingsRoute(hostId: host.id, botId: bot.id, tab: .role)))
      },
      onRenameChat: (resolvedChat != nil && !isSoleEmptyChat)
        ? {
          guard let target = resolvedChat else { return }
          renameDraft = displayTitle(for: target, bot: bot)
          renameTarget = target
        }
        : nil,
      onSetDefaultChat: canSetDefault
        ? {
          guard let target = resolvedChat else { return }
          setCurrentChatAsDefault(target, bot: bot)
        }
        : nil,
      onArchiveChat: canDismissCurrentChat
        ? {
          guard let target = resolvedChat else { return }
          archiveCurrentChat(target, bot: bot)
        }
        : nil,
      onDeleteChat: canDeleteCurrentChat
        ? {
          guard let target = resolvedChat else { return }
          deleteTarget = target
        }
        : nil,
      onOpenMemory: {
        app.open(.botPanel(BotPanelRoute(hostId: host.id, botId: bot.id, tab: .memory)))
      },
      onOpenSpace: {
        app.open(.botPanel(BotPanelRoute(hostId: host.id, botId: bot.id, tab: .space)))
      }
    )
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
          message: String(localized: "“\(title)” is now the default chat"),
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
        dismiss()
        guard !isEmpty else { return }
        let nextDefault = wasDefault ? updated.defaultChat : nil
        let message: String =
          if wasDefault, let nextDefault, nextDefault.sessionId != nil {
            String(
              localized: "Archived “\(title)”; “\(displayTitle(for: nextDefault, bot: updated))” is now default")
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
        dismiss()
        let nextDefault = wasDefault ? updated.defaultChat : nil
        let message: String =
          if wasDefault, let nextDefault, nextDefault.sessionId != nil {
            String(
              localized: "Deleted “\(title)”; “\(displayTitle(for: nextDefault, bot: updated))” is now default")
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

  @ViewBuilder
  private func statusBannerOverlay(_ bot: BotView) -> some View {
    if !host.state.isConnected {
      HStack(spacing: 8) {
        Image(icon: .wifiOff).font(Typography.icon(14)).foregroundStyle(Palette.warning)
        Text("\(host.displayName) is offline · Read-only until reconnected")
          .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
          .foregroundStyle(Palette.ink)
          .lineLimit(1)
        Spacer(minLength: 0)
      }
      .padding(.horizontal, 14)
      .padding(.vertical, 8)
      .background(Palette.warningTint)
      .overlay(alignment: .bottom) { Rectangle().fill(Palette.line).frame(height: 0.5) }
    } else if bot.paused {
      let callsCount = bot.pausedCalls?.count ?? 0
      HStack(spacing: 8) {
        Image(icon: .pause).font(Typography.icon(13, .semibold)).foregroundStyle(Palette.ink2)
        Text(
          callsCount > 0
            ? String(localized: "Paused · \(callsCount) external calls turned away")
            : String(localized: "Paused · Not dispatching new tasks")
        )
        .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
        .foregroundStyle(Palette.ink2)
        .lineLimit(1)
        Spacer(minLength: 6)
        if callsCount > 0 {
          Button("View") { showPausedCalls = true }
            .font(Typography.scaled(12, .semibold, relativeTo: .caption))
            .foregroundStyle(Palette.ink2)
            .buttonStyle(.plain)
        }
        Button("Resume") {
          host.setBotPaused(bot.id, paused: false)
        }
        .font(Typography.scaled(12, .semibold, relativeTo: .caption))
        .foregroundStyle(Palette.primaryInk)
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .background(Palette.primaryBg, in: Capsule())
        .buttonStyle(.plain)
      }
      .padding(.horizontal, 14)
      .padding(.vertical, 8)
      .background(Palette.subtle)
      .overlay(alignment: .bottom) { Rectangle().fill(Palette.line).frame(height: 0.5) }
    }
  }

  @ViewBuilder private var approvalDock: some View {
    BotWorkApprovalDock(
      items: waitingWorkItems,
      selectedId: $selectedWaitingId,
      asks: asks,
      onOpenSession: { targetHost, sessionId in
        app.open(SessionRef(hostId: targetHost.id, sessionId: sessionId), regular: sizeClass == .regular)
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
    let channels = BotDisplay.activeChannels(for: bot, allChannels: host.botChannels)
    let suggestions: [(icon: ImageResource, text: String)] =
      isDefaultChat
      ? BotDisplay.starterSuggestions(for: bot, host: host, channels: channels)
      : [
        (icon: .taskDaily, text: String(localized: "Summarize open work across my projects")),
        (icon: .note, text: String(localized: "Draft a weekly engineering recap")),
      ]

    return ScrollView {
      VStack(spacing: 0) {
        statusBannerOverlay(bot)
        Spacer(minLength: 36)
        BotAvatarView(
          avatar: bot.avatar,
          size: 64,
          status: bot.status,
          isPrivate: bot.isPrivate,
          offline: !host.state.isConnected,
          host: host,
          botId: bot.id,
          fallbackName: bot.name,
          ground: Palette.app
        )
        .shadow(color: .black.opacity(0.08), radius: 8, y: 3)

        Text(verbatim: isSoleEmptyChat ? bot.name : String(localized: "New chat with \(bot.name)"))
          .font(Typography.scaled(20, .semibold, relativeTo: .title3))
          .foregroundStyle(Palette.ink)
          .padding(.top, 14)

        if !bot.description.isEmpty {
          Text(verbatim: bot.description)
            .font(Typography.scaled(13.5, relativeTo: .footnote))
            .foregroundStyle(Palette.ink2)
            .multilineTextAlignment(.center)
            .lineSpacing(2)
            .frame(maxWidth: 305)
            .padding(.top, 6)
        }

        VStack(spacing: 7) {
          ForEach(Array(suggestions.enumerated()), id: \.offset) { _, item in
            Button {
              sendFirstMessage(bot: bot, text: item.text)
            } label: {
              HStack(spacing: 9) {
                Image(icon: item.icon)
                  .font(Typography.icon(15))
                  .foregroundStyle(Palette.ink3)
                Text(verbatim: item.text)
                  .font(Typography.scaled(13.5, relativeTo: .footnote))
                  .foregroundStyle(Palette.ink)
                  .lineLimit(1)
                Spacer(minLength: 0)
              }
              .padding(.horizontal, 13)
              .padding(.vertical, 11)
              .background(Palette.subtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
              .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain)
            .disabled(sendingFirst || !host.state.isConnected)
          }
        }
        .padding(.horizontal, 24)
        .padding(.top, 20)

        Spacer(minLength: 24)
      }
      .frame(maxWidth: .infinity)
    }
    .scrollDismissesKeyboard(.interactively)
    .onScrollPhaseChange { _, phase in
      if phase == .idle { firstKeyboard.reconcileIfNeeded() }
    }
    .background(Palette.app)
    .navigationBarTitleDisplayMode(.inline)
    .measureMenuSafeTop($firstSafeTop)
    .toolbarVisibility(.hidden, for: .tabBar)
    .toolbar {
      ToolbarItem(placement: .principal) {
        BotNavTitleView(context: headerCtx)
      }
      ToolbarItem(placement: .topBarTrailing) {
        BotNavTrailingActions(context: headerCtx)
      }
    }
    .safeAreaInset(edge: .bottom, spacing: 0) {
      VStack(spacing: 0) {
        Group {
          if shouldShowApprovalDock {
            approvalDock
              .transition(.move(edge: .bottom).combined(with: .opacity))
          } else {
            firstComposerStack(bot, header: headerCtx)
          }
        }
        .background {
          LinearGradient(
            stops: [
              .init(color: Palette.app.opacity(0), location: 0),
              .init(color: Palette.app, location: 0.3),
            ], startPoint: .top, endPoint: .bottom
          )
          .padding(.top, -24)
          .ignoresSafeArea(edges: .bottom)
          .allowsHitTesting(false)
        }
        KeyboardInsetSpacer(observer: firstKeyboard)
      }
    }
    .ignoresSafeArea(.keyboard, edges: .bottom)
    .background { KeyboardInsetAnchor(observer: firstKeyboard).ignoresSafeArea() }
  }

  private func firstComposerStack(_ bot: BotView, header: BotChatHeaderContext) -> some View {
    VStack(spacing: 0) {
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
      firstMessageComposer(bot, header: header)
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

  private func firstMessageComposer(_ bot: BotView, header: BotChatHeaderContext) -> some View {
    let connected = host.state.isConnected
    let trimmed = firstDraft.trimmingCharacters(in: .whitespacesAndNewlines)
    let canSend = !trimmed.isEmpty && !sendingFirst && connected
    let placeholderText: LocalizedStringResource =
      bot.handle.isEmpty
      ? "Message \(bot.name)…"
      : "Message \(bot.name) (@\(bot.handle))…"
    let agentId = firstAgentId(for: bot)
    let options = firstOptions(for: bot)
    let modeOption = options.first { $0.category == .mode }

    let trayFolded = ComposerTrayPlaceLayout.shouldFoldTray(
      keyboardVisible: firstKeyboard.isVisible,
      focused: firstFocused
    )
    return ComposerTray(dimmed: !connected, folded: trayFolded) {
      VStack(alignment: .leading, spacing: 10) {
        Group {
          if connected {
            PlainTextEditor(
              placeholder: placeholderText,
              text: $firstDraft,
              lines: 2...6,
              isFocused: $firstFocused,
              style: .callout,
              returnToSend: returnToSend,
              canSubmit: canSend,
              onSubmit: { sendFirstMessage(bot: bot, text: trimmed) }
            )
          } else {
            Text("You can send when \(host.displayName) is back")
              .font(.callout)
              .foregroundStyle(Palette.faint)
              .lineLimit(2, reservesSpace: true)
              .frame(maxWidth: .infinity, alignment: .leading)
          }
        }
        .padding(.horizontal, 8)

        HStack(spacing: 6) {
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
      HostIcon(host.info, size: 14, relativeTo: .footnote)
        .overlay(alignment: .topTrailing) { ConnectionMark(signal: host.signal, size: 5).offset(x: 5, y: -3) }
        .padding(.trailing, 3)
        .fixedSize()
        .layoutPriority(ComposerTrayPlaceLayout.iconPriority)
      Text(verbatim: host.displayName)
        .lineLimit(1)
        .truncationMode(.tail)
        .layoutPriority(ComposerTrayPlaceLayout.hostNamePriority)
      let grantCount = bot.effectiveGrants.count
      Button {
        app.open(.botSettings(BotSettingsRoute(hostId: host.id, botId: bot.id, tab: .resources)))
      } label: {
        TrayItem(
          title: grantCount == 0
            ? String(localized: "No resources")
            : String(localized: "\(grantCount) granted"),
          picks: true
        ) {
          Image(icon: .shieldCheck).font(Typography.icon(13.5)).foregroundStyle(Palette.iconInk)
        }
        .frame(minHeight: 34)
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .disabled(!connected)
      .padding(.leading, 8)
      .layoutPriority(ComposerTrayPlaceLayout.botProjectsPriority)
      Spacer(minLength: 6)
        .layoutPriority(ComposerTrayPlaceLayout.spacerPriority)
      if !connected {
        TrayConnectionBadge(signal: host.signal)
          .layoutPriority(ComposerTrayPlaceLayout.connectionBadgePriority)
      }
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
        let isOutside = header.isOutsideGroup
        let modeDisabled: ((String) -> Bool)? =
          ceiling != .full
          ? { !BotPermissionMode.isAllowed(agentId: agentId, mode: $0, ceiling: ceiling) }
          : nil
        let footerNote =
          isOutside
          ? String(
            localized:
              "Outside group chats are capped at \(BotV2Labels.grantLevelTitle(ceiling)); higher modes are locked.")
          : String(
            localized:
              "Applies to this Bot's chat in its own space; work sessions dispatched to projects stay within Resources."
          )
        let footerActionTitle =
          isOutside ? String(localized: "Settings › Entries") : String(localized: "Settings › Resources")
        ModeMenu(
          option: mode,
          running: false,
          maxHeight: room,
          isDisabled: modeDisabled,
          footerNote: footerNote,
          footerActionTitle: footerActionTitle,
          onFooterAction: {
            closeFirstCard()
            if isOutside {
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
        app.open(SessionRef(hostId: targetHost.id, sessionId: sid), regular: sizeClass == .regular)
        return
      }
    }
    app.open(.botPanel(BotPanelRoute(hostId: host.id, botId: botId, tab: .tasks)))
  }

  private func sendFirstMessage(bot: BotView, text: String) {
    guard !text.isEmpty else { return }
    sendingFirst = true
    sendError = nil
    firstDraft = ""
    let chosenStart = pendingModel.map {
      BotChatStart(agentId: $0.agentId, model: $0.model, effort: $0.effort, mode: $0.mode)
    }
    let targetChatId = chat?.id ?? chatId
    Task {
      do {
        let result: BotSendMainResult
        if chosenStart == nil && isDefaultChat && targetChatId == "main" {
          result = try await host.sendBotMain(botId: bot.id, text: text)
        } else {
          result = try await host.sendBotChat(
            botId: bot.id, chatId: targetChatId, text: text, start: chosenStart)
        }
        activeSessionId = result.sessionId
      } catch {
        firstDraft = text
        sendError = host.words(for: error)
      }
      sendingFirst = false
    }
  }
}

// MARK: - 共享 Bot 对话头部上下文与停靠栏组件

/// 透传给 `SessionScreen` 与 `ComposerArea` 的 Bot 对话上下文。
struct BotChatHeaderContext {
  let bot: BotView
  let host: HostModel
  var chat: BotChat? = nil
  var chatTitle: String = ""
  var chatLevel: BotGrantLevel = .commands
  var chatCeiling: BotGrantLevel = .full
  var isDefaultChat: Bool = false
  var isOutsideGroup: Bool = false
  var isEmptyChat: Bool = false
  var canSetDefault: Bool = false
  let channels: [BotChannelView]
  let activeBadgeCount: Int
  let waitingCount: Int
  let activeWorkRequest: BotRequest?
  let onOpenInfo: () -> Void
  let onQuickDispatch: () -> Void
  let onOpenProjects: () -> Void
  var onOpenEntries: () -> Void = {}
  let onOpenActiveWork: () -> Void
  let onTogglePause: () -> Void
  let onArchiveDone: () -> Void
  let onEditBot: () -> Void
  var onRenameChat: (() -> Void)? = nil
  var onSetDefaultChat: (() -> Void)? = nil
  var onArchiveChat: (() -> Void)? = nil
  var onDeleteChat: (() -> Void)? = nil
  var onOpenMemory: (() -> Void)? = nil
  var onOpenSpace: (() -> Void)? = nil
}

/// 兼容旧引用的快捷派发标签（保留以免旧文件失效）。
struct BotQuickDispatchChip: View {
  var body: some View {
    HStack(spacing: 5) {
      Image(icon: .bolt).font(Typography.icon(15, .medium))
      Text("Tasks").fontWeight(.medium).fixedSize()
    }
    .foregroundStyle(Palette.ink)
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

/// 单条对话页极简顶栏标题：直接显示当前对话标题与 `<Bot> · <Host>`（无下拉切换菜单）。
struct BotNavTitleView: View {
  let context: BotChatHeaderContext

  init(context: BotChatHeaderContext) {
    self.context = context
  }

  init(host: HostModel, bot: BotView, waitingCount: Int = 0, onTap: @escaping () -> Void) {
    self.context = BotChatHeaderContext(
      bot: bot, host: host, chatTitle: bot.name, channels: [], activeBadgeCount: waitingCount,
      waitingCount: waitingCount, activeWorkRequest: nil, onOpenInfo: onTap, onQuickDispatch: {},
      onOpenProjects: {}, onOpenActiveWork: {}, onTogglePause: {}, onArchiveDone: {}, onEditBot: {})
  }

  var body: some View {
    let titleText = context.chatTitle.isEmpty ? context.bot.name : context.chatTitle
    let subText = "\(context.bot.name) · \(context.host.displayName)"
    Button(action: context.onOpenInfo) {
      HStack(spacing: 8) {
        BotAvatarView(
          avatar: context.bot.avatar,
          size: 28,
          status: context.bot.status,
          isPrivate: context.bot.isPrivate,
          offline: !context.host.state.isConnected,
          host: context.host,
          botId: context.bot.id,
          fallbackName: context.bot.name,
          ground: Palette.app
        )
        VStack(alignment: .leading, spacing: 1) {
          Text(verbatim: titleText)
            .font(Typography.scaled(15, .semibold, relativeTo: .headline))
            .foregroundStyle(Palette.ink)
            .lineLimit(1)
          Text(verbatim: subText)
            .font(Typography.scaled(11.5, context.waitingCount > 0 ? .medium : .regular, relativeTo: .caption2))
            .foregroundStyle(context.waitingCount > 0 ? Palette.att : Palette.ink3)
            .lineLimit(1)
        }
      }
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
  }
}

/// 对话页顶栏右侧轻操作区：面板入口（带等待计数徽标）+ 原生选项菜单。
struct BotNavTrailingActions: View {
  let context: BotChatHeaderContext

  init(context: BotChatHeaderContext) {
    self.context = context
  }

  init(
    bot: BotView, host: HostModel, activeBadgeCount: Int, onOpenInfo: @escaping () -> Void,
    onQuickDispatch: (() -> Void)? = nil, onOpenProjects: (() -> Void)? = nil,
    onEditBot: (() -> Void)? = nil, onTogglePause: @escaping () -> Void,
    onArchiveDone: @escaping () -> Void
  ) {
    self.context = BotChatHeaderContext(
      bot: bot, host: host, channels: [], activeBadgeCount: activeBadgeCount,
      waitingCount: bot.needsYouCount, activeWorkRequest: nil, onOpenInfo: onOpenInfo,
      onQuickDispatch: onQuickDispatch ?? {}, onOpenProjects: onOpenProjects ?? {},
      onOpenActiveWork: {}, onTogglePause: onTogglePause, onArchiveDone: onArchiveDone,
      onEditBot: onEditBot ?? {})
  }

  var body: some View {
    HStack(spacing: 12) {
      Button(action: context.onOpenInfo) {
        Image(icon: .panel)
          .font(Typography.icon(18))
          .overlay(alignment: .topTrailing) {
            if context.activeBadgeCount > 0 {
              Text(context.activeBadgeCount, format: .number)
                .font(.system(size: 9.5, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(.white)
                .padding(.horizontal, 4)
                .frame(minWidth: 16, minHeight: 16)
                .background(context.waitingCount > 0 ? Palette.attDot : Palette.control, in: Capsule())
                .offset(x: 7, y: -7)
            }
          }
      }
      .accessibilityLabel(Text("Tasks"))

      Menu {
        Section {
          Button(action: context.onOpenInfo) {
            Label("Tasks", image: .taskDaily)
          }
          if let onOpenMemory = context.onOpenMemory {
            Button(action: onOpenMemory) {
              Label("Memory", image: .brain)
            }
          }
          if let onOpenSpace = context.onOpenSpace {
            Button(action: onOpenSpace) {
              Label("Space", image: .folder)
            }
          }
          Button(action: context.onOpenProjects) {
            Label("Resources & grants", image: .shieldCheck)
          }
          Button(action: context.onEditBot) {
            Label("Bot settings", image: .settings)
          }
        }
        Section {
          Button(action: context.onTogglePause) {
            Label(context.bot.paused ? "Resume Bot" : "Pause Bot", image: context.bot.paused ? .play : .pause)
          }
          .disabled(!context.host.state.isConnected)
        }
        if context.onRenameChat != nil || context.onSetDefaultChat != nil || context.onArchiveChat != nil
          || context.onDeleteChat != nil
        {
          Section {
            if let onRenameChat = context.onRenameChat {
              Button(action: onRenameChat) {
                Label("Rename", image: .edit)
              }
              .disabled(!context.host.state.isConnected)
            }
            if let onSetDefaultChat = context.onSetDefaultChat {
              Button(action: onSetDefaultChat) {
                Label("Set as default chat", image: .home)
              }
              .disabled(!context.host.state.isConnected)
            }
            if let onArchiveChat = context.onArchiveChat {
              Button(action: onArchiveChat) {
                Label(
                  context.isEmptyChat ? "Close empty chat" : "Archive this chat",
                  image: context.isEmptyChat ? .close : .archive
                )
              }
              .disabled(!context.host.state.isConnected)
            }
            if let onDeleteChat = context.onDeleteChat {
              Button(role: .destructive, action: onDeleteChat) {
                Label("Delete this chat…", image: .trash)
              }
              .disabled(!context.host.state.isConnected)
            }
          }
        }
      } label: {
        Image(icon: .more)
      }
      .menuOrder(.fixed)
      .accessibilityLabel(Text("Chat options"))
    }
  }
}

// MARK: - 拇指区液态玻璃审批停靠栏

/// 待审批的 `bot_work` 工作项模型。
struct WaitingBotWork: Identifiable {
  let id: String
  var botName: String = ""
  let request: BotRequest?
  let targetHost: HostModel?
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
      let ask = item.targetHost.flatMap { host in item.sessionId.flatMap { asks.ask(host, $0) } }
      let answerer = item.targetHost.flatMap { host in item.sessionId.map { asks.answerer(host, $0) } }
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

        if let approve {
          Button(action: approve.action) {
            Label {
              approve.title
            } icon: {
              Image(icon: approve.icon)
            }
          }
          .buttonStyle(.dock(.primary))
          .disabled(item.targetHost?.state.isConnected != true)
        } else if let targetHost = item.targetHost, let sessionId = item.sessionId {
          Button {
            onOpenSession(targetHost, sessionId)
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
            .disabled(item.targetHost?.state.isConnected != true)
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
    }
  }

  private func headerLine(_ item: WaitingBotWork) -> String {
    var parts = [String(localized: "Needs approval")]
    if !item.hostName.isEmpty { parts.append(item.hostName) }
    if !item.projectName.isEmpty { parts.append(item.projectName) }
    return parts.joined(separator: " · ")
  }
}

extension BotWorkbenchSheet.Tab: Identifiable {
  var id: Self { self }
}
