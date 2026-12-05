import KettuKit
import SwiftUI

/// Bot 面板 · Tasks 标签页：
/// - 对话筛选器（All chats / 按具体对话过滤）与槽位/今日用量条；
/// - 5 分组：Needs you / Running（含转交工单）/ Queued（支持提到前面）/ Waiting for computer（支持离线改派）/ Done & issues (7d)；
/// - 点击任一任务推入 `BotTaskDetailView`，点击近 7 天汇总推入 `BotDoneIssuesView`。
struct BotTasksView: View {
  let host: HostModel
  let bot: BotView

  @Environment(AppModel.self) private var app
  @Environment(\.horizontalSizeClass) private var sizeClass

  @State private var selectedChatId: String? = nil
  @State private var selectedRequest: BotRequest?
  @State private var moveTargetRequest: BotRequest?
  @State private var showDoneIssues = false
  @State private var showWorkRecord = false
  @State private var actionFailure: String?

  private var online: Bool { host.state.isConnected }

  private var allRequests: [BotRequest] {
    let raw = host.requests(forBot: bot.id).filter { $0.archivedAt == nil }
    guard let selectedChatId else { return raw }
    let chat = bot.chat(id: selectedChatId)
    let sessionId = chat?.sessionId
    return raw.filter { req in
      if let sid = sessionId, req.source.sessionId == sid { return true }
      if bot.isDefaultChat(chat) && (req.source.kind == .main && req.source.sessionId == nil) { return true }
      if let ch = chat?.channel, req.source.channelKey == ch.channelKey, req.source.chatId == ch.chatId { return true }
      return false
    }
  }

  private var needsYouRequests: [BotRequest] {
    allRequests.filter { req in
      req.status == .waitingUser || req.status == .approvalTimeout
        || (req.delivery?.awaitsChoice == true) || (req.delivery?.isUnfinished == true)
    }
    .sorted { $0.updatedAt > $1.updatedAt }
  }

  private var runningRequests: [BotRequest] {
    allRequests.filter { $0.status == .running }
      .sorted { $0.updatedAt > $1.updatedAt }
  }

  private var runningHandoffs: [BotHandoffView] {
    (bot.handoffs ?? []).filter { $0.status == .running }
  }

  private var queuedRequests: [BotRequest] {
    allRequests.filter { $0.status == .queued || $0.status == .received }
      .sorted { $0.queueOrderKey < $1.queueOrderKey }
  }

  private var waitingHostRequests: [BotRequest] {
    allRequests.filter { $0.status == .waitingHost }
      .sorted { $0.createdAt > $1.createdAt }
  }

  private var recent7dTerminal: [BotRequest] {
    let cutoff = Date().timeIntervalSince1970 * 1000 - 7 * 24 * 60 * 60 * 1000
    return allRequests.filter { $0.status.isTerminal && $0.updatedAt >= cutoff }
      .sorted { $0.updatedAt > $1.updatedAt }
  }

  private var activeSlots: Int {
    host.requests(forBot: bot.id).count { $0.archivedAt == nil && $0.status.holdsSlot }
  }

  var body: some View {
    List {
      // 顶部：槽位条 + 对话筛选器
      Section {
        slotUsageCard
        if bot.allChats.count > 1 {
          chatFilterBar
        }
      }
      .listRowBackground(Color.clear)
      .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 4, trailing: 16))
      .listRowSeparator(.hidden)

      // 1. Needs you
      let replyWaits = bot.channelReplies ?? []
      let grantAsks = bot.grantAsks ?? []
      if !needsYouRequests.isEmpty || !replyWaits.isEmpty || !grantAsks.isEmpty {
        Section {
          ForEach(grantAsks) { ask in
            grantAskRow(ask)
          }
          ForEach(replyWaits) { wait in
            channelReplyWaitRow(wait)
          }
          ForEach(needsYouRequests) { req in
            requestRow(req)
          }
        } header: {
          HStack(spacing: 6) {
            Circle().fill(Palette.attDot).frame(width: 7, height: 7)
            Text("Needs you")
              .foregroundStyle(Palette.att)
          }
        }
      }

      // 2. Running
      if !runningRequests.isEmpty || !runningHandoffs.isEmpty {
        Section("Running") {
          ForEach(runningRequests) { req in
            requestRow(req)
          }
          ForEach(runningHandoffs) { handoff in
            handoffRow(handoff)
          }
        }
      }

      // 3. Queued
      if !queuedRequests.isEmpty {
        Section("Queued") {
          ForEach(Array(queuedRequests.enumerated()), id: \.element.id) { index, req in
            queuedRow(req, isFirst: index == 0)
          }
        }
      }

      // 4. Waiting for computer
      if !waitingHostRequests.isEmpty {
        Section("Waiting for computer") {
          ForEach(waitingHostRequests) { req in
            waitingHostRow(req)
          }
        }
      }

      // 5. Done & issues (7 days) + Work record
      Section("History") {
        let issuesCount = recent7dTerminal.count { $0.status == .failed || $0.status == .expired }
        Button {
          showDoneIssues = true
        } label: {
          HStack(spacing: 10) {
            Image(icon: issuesCount > 0 ? .alert : .checkCircle)
              .font(Typography.icon(17))
              .foregroundStyle(issuesCount > 0 ? Palette.att : Palette.ink2)
            VStack(alignment: .leading, spacing: 2) {
              Text("Last 7 days")
                .font(Typography.scaled(15, .medium, relativeTo: .body))
                .foregroundStyle(Palette.ink)
              Text(
                issuesCount > 0
                  ? String(localized: "\(recent7dTerminal.count) finished · \(issuesCount) need attention")
                  : String(localized: "\(recent7dTerminal.count) finished")
              )
              .font(Typography.scaled(12.5, relativeTo: .caption))
              .foregroundStyle(issuesCount > 0 ? Palette.att : Palette.ink3)
            }
            Spacer(minLength: 8)
            Image(icon: .chevronRight).font(Typography.icon(12)).foregroundStyle(.tertiary)
          }
        }
        .buttonStyle(.plain)

        Button {
          showWorkRecord = true
        } label: {
          HStack(spacing: 10) {
            Image(icon: .history).font(Typography.icon(17)).foregroundStyle(Palette.ink2)
            Text("All work record")
              .font(Typography.scaled(15, .medium, relativeTo: .body))
              .foregroundStyle(Palette.ink)
            Spacer(minLength: 8)
            Image(icon: .chevronRight).font(Typography.icon(12)).foregroundStyle(.tertiary)
          }
        }
        .buttonStyle(.plain)
      }
    }
    .listStyle(.insetGrouped)
    .scrollContentBackground(.hidden)
    .background(Palette.app)
    .overlay {
      if allRequests.isEmpty && (bot.channelReplies?.isEmpty ?? true) && (bot.grantAsks?.isEmpty ?? true) {
        ContentUnavailableView(
          "No active tasks",
          image: .taskDaily,
          description: Text("Tasks \(bot.name) dispatches across your computers show up here.")
        )
      }
    }
    .navigationDestination(item: $selectedRequest) { req in
      BotTaskDetailView(host: host, bot: bot, requestId: req.id)
    }
    .navigationDestination(isPresented: $showDoneIssues) {
      BotDoneIssuesView(host: host, bot: bot)
    }
    .navigationDestination(isPresented: $showWorkRecord) {
      BotWorkRecordView(host: host, bot: bot)
    }
    .sheet(item: $moveTargetRequest) { req in
      BotMoveRequestSheet(host: host, bot: bot, request: req) { moved in
        moveTargetRequest = nil
        app.toast = Toast(message: String(localized: "Moved to \(moved.targetHostName)")) {}
      }
    }
    .failureAlert($actionFailure)
    .refreshable {
      await host.refreshBots()
    }
  }

  // MARK: - 槽位条与对话筛选器

  private var slotUsageCard: some View {
    let maxConc = max(1, bot.limits.maxConcurrent)
    let ratio = min(1.0, Double(activeSlots) / Double(maxConc))
    return VStack(alignment: .leading, spacing: 8) {
      HStack {
        Text("Slots \(activeSlots)/\(maxConc)")
          .font(Typography.scaled(13, .semibold, relativeTo: .footnote))
          .foregroundStyle(Palette.ink)
          .monospacedDigit()
        Spacer()
        Text("Today \(bot.todayCount)/\(bot.limits.maxDaily)")
          .font(Typography.scaled(12.5, relativeTo: .caption))
          .foregroundStyle(Palette.ink3)
          .monospacedDigit()
      }
      GeometryReader { geo in
        ZStack(alignment: .leading) {
          Capsule().fill(Palette.subtle)
          Capsule()
            .fill(activeSlots >= maxConc ? Palette.att : Palette.control)
            .frame(width: max(ratio > 0 ? 8 : 0, geo.size.width * ratio))
        }
      }
      .frame(height: 6)
    }
    .padding(12)
    .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    .overlay {
      RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Palette.line, lineWidth: 0.5)
    }
  }

  private var chatFilterBar: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 6) {
        filterChip(title: String(localized: "All chats"), active: selectedChatId == nil) {
          selectedChatId = nil
        }
        ForEach(bot.allChats.filter { !$0.archived }) { chat in
          let title: String = {
            if let chTitle = chat.channel?.chatTitle, !chTitle.isEmpty { return chTitle }
            if !chat.title.isEmpty { return chat.title }
            if let sid = chat.sessionId, let summaryTitle = host.summary(sid)?.title, !summaryTitle.isEmpty {
              return summaryTitle
            }
            return String(localized: "New chat")
          }()
          filterChip(title: title, active: selectedChatId == chat.id) {
            selectedChatId = chat.id
          }
        }
      }
    }
  }

  private func filterChip(title: String, active: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Text(verbatim: title)
        .font(Typography.scaled(12.5, active ? .semibold : .medium, relativeTo: .caption))
        .foregroundStyle(active ? Palette.primaryInk : Palette.ink2)
        .padding(.horizontal, 11)
        .padding(.vertical, 6)
        .background(active ? Palette.primaryBg : Palette.card, in: Capsule())
        .overlay {
          Capsule().strokeBorder(active ? Palette.control.opacity(0.35) : Palette.line, lineWidth: 0.5)
        }
    }
    .buttonStyle(.plain)
  }

  // MARK: - 各类任务行

  private func grantAskRow(_ ask: BotGrantAsk) -> some View {
    Button {
      let chatId = bot.chat(forSessionId: ask.sessionId)?.id ?? bot.defaultChat?.id ?? "main"
      app.open(.botChat(BotChatRoute(hostId: host.id, botId: bot.id, chatId: chatId)))
    } label: {
      HStack(spacing: 10) {
        Image(icon: ask.ssh != nil ? .server : .shield)
          .font(Typography.icon(17))
          .foregroundStyle(Palette.att)
        VStack(alignment: .leading, spacing: 3) {
          if let ssh = ask.ssh {
            Text("SSH access · \(ssh.alias)")
              .font(Typography.scaled(14.5, .semibold, relativeTo: .callout))
              .foregroundStyle(Palette.ink)
            Text("\(ask.hostName) · \(BotV2Labels.sshLevelTitle(ssh.level))")
              .font(Typography.scaled(12.5, relativeTo: .caption))
              .foregroundStyle(Palette.ink2)
          } else {
            Text(ask.projectName ?? ask.hostName)
              .font(Typography.scaled(14.5, .semibold, relativeTo: .callout))
              .foregroundStyle(Palette.ink)
            Text("Requesting \(BotV2Labels.grantLevelTitle(ask.level)) on \(ask.hostName)")
              .font(Typography.scaled(12.5, relativeTo: .caption))
              .foregroundStyle(Palette.ink2)
          }
        }
        Spacer(minLength: 6)
        Text("Review")
          .font(Typography.scaled(12.5, .semibold, relativeTo: .caption))
          .foregroundStyle(Palette.att)
      }
      .padding(.vertical, 2)
    }
    .buttonStyle(.plain)
  }

  private func channelReplyWaitRow(_ wait: BotChannelReplyWait) -> some View {
    Button {
      app.open(.botChat(BotChatRoute(hostId: host.id, botId: bot.id, chatId: wait.chatId)))
    } label: {
      HStack(spacing: 10) {
        Image(icon: .reply)
          .font(Typography.icon(17))
          .foregroundStyle(Palette.att)
        VStack(alignment: .leading, spacing: 3) {
          Text(verbatim: wait.chatTitle.isEmpty ? String(localized: "Group reply") : wait.chatTitle)
            .font(Typography.scaled(14.5, .semibold, relativeTo: .callout))
            .foregroundStyle(Palette.ink)
          Text("Reply held for your review · \(BotV2Labels.relativeTime(wait.createdAt))")
            .font(Typography.scaled(12.5, relativeTo: .caption))
            .foregroundStyle(Palette.ink2)
        }
        Spacer(minLength: 6)
        Text("Review")
          .font(Typography.scaled(12.5, .semibold, relativeTo: .caption))
          .foregroundStyle(Palette.att)
      }
      .padding(.vertical, 2)
    }
    .buttonStyle(.plain)
  }

  private func requestRow(_ req: BotRequest) -> some View {
    let badge = BotV2Labels.requestStatusLabel(req.status)
    return Button {
      selectedRequest = req
    } label: {
      VStack(alignment: .leading, spacing: 5) {
        HStack(spacing: 7) {
          if req.status == .running {
            DotMatrix(phase: .chase, size: 12, tint: Palette.online)
          } else if req.status == .waitingUser || req.status == .approvalTimeout {
            Circle().fill(Palette.attDot).frame(width: 7.5, height: 7.5)
          }
          Text(verbatim: req.title.isEmpty ? req.projectName : req.title)
            .font(Typography.scaled(15, .medium, relativeTo: .body))
            .foregroundStyle(Palette.ink)
            .lineLimit(1)
          Spacer(minLength: 4)
          Text(verbatim: badge.text)
            .font(Typography.scaled(11, .semibold, relativeTo: .caption2))
            .foregroundStyle(badge.ink)
            .padding(.horizontal, 7)
            .padding(.vertical, 2.5)
            .background(badge.tint, in: Capsule())
        }

        HStack(spacing: 6) {
          Text(verbatim: placeText(req))
            .lineLimit(1)
          if let branch = req.branch, !branch.isEmpty {
            Text(verbatim: "· \(branch)").lineLimit(1)
          }
          Spacer(minLength: 4)
          if let lvl = req.level {
            BotGrantLevelPill(level: lvl, compact: true)
          }
        }
        .font(Typography.scaled(12.5, relativeTo: .caption))
        .foregroundStyle(Palette.ink3)

        if let delivery = req.delivery {
          deliveryMiniLine(delivery)
        } else if let waitTitle = req.waitingTitle, !waitTitle.isEmpty {
          Text(verbatim: waitTitle)
            .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
            .foregroundStyle(Palette.att)
            .lineLimit(1)
        }
      }
      .padding(.vertical, 2)
    }
    .buttonStyle(.plain)
  }

  @ViewBuilder
  private func deliveryMiniLine(_ delivery: BotDelivery) -> some View {
    if delivery.isUnfinished {
      Text("Delivery unfinished · Continue or discard")
        .font(Typography.scaled(12, .medium, relativeTo: .caption))
        .foregroundStyle(Palette.att)
    } else if delivery.awaitsChoice {
      Text("Ready to deliver · Choose Push PR, Merge, or Discard")
        .font(Typography.scaled(12, .medium, relativeTo: .caption))
        .foregroundStyle(Palette.att)
    } else if !delivery.steps.isEmpty {
      HStack(spacing: 5) {
        ForEach(Array(delivery.steps.enumerated()), id: \.offset) { _, step in
          HStack(spacing: 3) {
            Circle()
              .fill(stepColor(step.state))
              .frame(width: 5.5, height: 5.5)
            Text(verbatim: BotV2Labels.deliveryStepTitle(step))
              .font(Typography.scaled(11, .medium, relativeTo: .caption2))
              .foregroundStyle(Palette.ink2)
          }
        }
      }
    }
  }

  private func stepColor(_ state: BotDeliveryStepState) -> Color {
    switch state {
    case .done: Palette.online
    case .running: Palette.control
    case .failed: Palette.danger
    case .todo: Palette.disabled
    }
  }

  private func handoffRow(_ handoff: BotHandoffView) -> some View {
    let targetBot = host.bot(handoff.toBotId)
    return HStack(spacing: 10) {
      DotMatrix(phase: .chase, size: 12, tint: Palette.info)
      VStack(alignment: .leading, spacing: 2) {
        Text(verbatim: handoff.title.isEmpty ? String(localized: "Handed-off task") : handoff.title)
          .font(Typography.scaled(14.5, .medium, relativeTo: .callout))
          .foregroundStyle(Palette.ink)
          .lineLimit(1)
        Text("Handed to \(targetBot?.name ?? handoff.toBotId) · \(BotV2Labels.relativeTime(handoff.createdAt))")
          .font(Typography.scaled(12, relativeTo: .caption))
          .foregroundStyle(Palette.ink3)
      }
      Spacer()
    }
    .padding(.vertical, 2)
  }

  private func queuedRow(_ req: BotRequest, isFirst: Bool) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      requestRow(req)
      HStack(spacing: 8) {
        if let waits = req.waitsFor, !waits.isEmpty {
          Text(
            req.waitsForWriter == true
              ? String(localized: "Waiting for folder writer")
              : String(localized: "Waiting for earlier task")
          )
          .font(Typography.scaled(12, relativeTo: .caption))
          .foregroundStyle(Palette.ink3)
        }
        Spacer(minLength: 4)
        if !isFirst {
          Button("Move to front") {
            Task {
              do { _ = try await host.moveBotRequestToFront(requestId: req.id) } catch {
                actionFailure = host.words(for: error)
              }
            }
          }
          .font(Typography.scaled(12.5, .semibold, relativeTo: .caption))
          .foregroundStyle(Palette.primaryInk)
          .buttonStyle(.plain)
          .disabled(!online)
        }
        Button("Cancel") {
          Task { await host.cancelBotRequest(req.id) }
        }
        .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
        .foregroundStyle(Palette.danger)
        .buttonStyle(.plain)
        .disabled(!online)
      }
    }
  }

  private func waitingHostRow(_ req: BotRequest) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      requestRow(req)
      HStack(spacing: 10) {
        Button("Move to another computer") {
          moveTargetRequest = req
        }
        .font(Typography.scaled(12.5, .semibold, relativeTo: .caption))
        .foregroundStyle(Palette.primaryInk)
        .buttonStyle(.plain)
        .disabled(!online)

        Button("Retry") {
          Task { await host.retryPendingBotRequest(req.id) }
        }
        .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
        .foregroundStyle(Palette.ink2)
        .buttonStyle(.plain)
        .disabled(!online)

        Spacer()

        Button("Cancel") {
          Task { await host.cancelBotRequest(req.id) }
        }
        .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
        .foregroundStyle(Palette.danger)
        .buttonStyle(.plain)
        .disabled(!online)
      }
    }
  }

  private func placeText(_ req: BotRequest) -> String {
    if req.workspace == true { return String(localized: "Bot space · \(host.displayName)") }
    let proj = req.projectName.isEmpty ? (req.projectPath as NSString).lastPathComponent : req.projectName
    let hostLabel = req.targetHostName.isEmpty ? host.displayName : req.targetHostName
    return proj.isEmpty ? hostLabel : "\(proj) · \(hostLabel)"
  }
}

// MARK: - 任务详情页

struct BotTaskDetailView: View {
  let host: HostModel
  let bot: BotView
  let requestId: String

  @Environment(AppModel.self) private var app
  @Environment(\.horizontalSizeClass) private var sizeClass
  @State private var busyAction = false
  @State private var moveOpen = false
  @State private var failure: String?

  private var request: BotRequest? {
    host.botRequests.first { $0.id == requestId }
  }

  private var online: Bool { host.state.isConnected }

  var body: some View {
    Group {
      if let req = request {
        let badge = BotV2Labels.requestStatusLabel(req.status)
        List {
          Section {
            VStack(alignment: .leading, spacing: 8) {
              HStack {
                Text(verbatim: badge.text)
                  .font(Typography.scaled(12, .semibold, relativeTo: .caption))
                  .foregroundStyle(badge.ink)
                  .padding(.horizontal, 8)
                  .padding(.vertical, 3)
                  .background(badge.tint, in: Capsule())
                Spacer()
                if let lvl = req.level {
                  BotGrantLevelPill(level: lvl)
                }
              }
              Text(verbatim: req.title.isEmpty ? req.projectName : req.title)
                .font(Typography.scaled(18, .semibold, relativeTo: .headline))
                .foregroundStyle(Palette.ink)
              if let summary = req.summary, !summary.isEmpty {
                Text(verbatim: summary)
                  .font(Typography.scaled(14, relativeTo: .subheadline))
                  .foregroundStyle(Palette.ink2)
              }
              if let err = req.error, !err.isEmpty {
                Text(verbatim: err)
                  .font(Typography.scaled(13.5, relativeTo: .footnote))
                  .foregroundStyle(Palette.danger)
                  .padding(10)
                  .frame(maxWidth: .infinity, alignment: .leading)
                  .background(Palette.dangerTint, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
              }
            }
            .padding(.vertical, 4)
          }

          if let delivery = req.delivery {
            Section("Code delivery") {
              BotDeliveryDetailBlock(
                delivery: delivery,
                branch: req.branch,
                busy: busyAction,
                disabled: !online,
                onAction: { action in performDeliveryAction(req, action: action) }
              )
            }
          }

          Section("Details") {
            LabeledContent("Computer", value: req.targetHostName.isEmpty ? host.displayName : req.targetHostName)
            if req.workspace == true {
              LabeledContent("Folder", value: String(localized: "Bot space"))
            } else if !req.projectName.isEmpty {
              LabeledContent("Project", value: req.projectName)
            }
            if let branch = req.branch, !branch.isEmpty {
              LabeledContent("Branch", value: branch)
            }
            LabeledContent("Agent", value: req.model ?? host.agentName(req.agentId))
            if let worked = req.workedMs, worked > 0 {
              LabeledContent("Worked", value: BotV2Labels.durationText(worked))
            }
            if let attempt = req.attempt, attempt > 1 {
              LabeledContent("Attempt", value: "#\(attempt)")
            }
            LabeledContent("Created", value: BotV2Labels.relativeTime(req.createdAt))
          }

          if !req.prompt.isEmpty {
            Section("Instruction") {
              Text(verbatim: req.prompt)
                .font(Typography.scaled(14, relativeTo: .footnote))
                .foregroundStyle(Palette.ink2)
                .textSelection(.enabled)
            }
          }
        }
        .listStyle(.insetGrouped)
        .navigationTitle("Task details")
        .navigationBarTitleDisplayMode(.inline)
        .kettuSafeAreaBar(edge: .bottom) {
          bottomActionBar(req)
        }
        .sheet(isPresented: $moveOpen) {
          BotMoveRequestSheet(host: host, bot: bot, request: req) { _ in moveOpen = false }
        }
      } else {
        ContentUnavailableView("Task not found", image: .taskDaily)
      }
    }
    .failureAlert($failure)
  }

  private func bottomActionBar(_ req: BotRequest) -> some View {
    HStack(spacing: 8) {
      if let sid = req.sessionId {
        let targetHost = req.targetHostId.flatMap { app.host($0) } ?? (req.targetHostId == nil ? host : nil)
        if let targetHost {
          Button {
            app.open(SessionRef(hostId: targetHost.id, sessionId: sid), regular: sizeClass == .regular)
          } label: {
            Label("Open session", image: .external)
              .frame(maxWidth: .infinity)
          }
          .buttonStyle(.dock(.primary))
        }
      }
      if req.status == .waitingHost {
        Button {
          moveOpen = true
        } label: {
          Label("Move computer", image: .swap)
        }
        .buttonStyle(.secondary(.regular, fill: true))
        .disabled(!online)
      }
      if req.status == .failed || req.status == .approvalTimeout || req.status == .waitingHost {
        Button {
          Task { await host.retryPendingBotRequest(req.id) }
        } label: {
          Label("Retry", image: .refresh)
        }
        .buttonStyle(.secondary(.regular, fill: true))
        .disabled(!online)
      }
      if !req.status.isTerminal {
        Button {
          Task { await host.cancelBotRequest(req.id) }
        } label: {
          Label("Cancel", image: .stop)
        }
        .buttonStyle(.quiet(.regular, fill: true))
        .disabled(!online)
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 10)
    .kettuGlass(in: RoundedRectangle(cornerRadius: 24, style: .continuous), fallback: .tray)
    .padding(.horizontal, 12)
    .padding(.bottom, 6)
  }

  private func performDeliveryAction(_ req: BotRequest, action: BotDeliveryAction) {
    busyAction = true
    Task {
      defer { busyAction = false }
      do {
        _ = try await host.botDeliveryAction(requestId: req.id, action: action)
      } catch {
        failure = host.words(for: error)
      }
    }
  }
}

/// 代码交付卡片的可复用块（同时供 `BotTaskDetailView` 与会话流 `bot_delivery` 卡片复用）。
struct BotDeliveryDetailBlock: View {
  let delivery: BotDelivery
  var branch: String? = nil
  var busy: Bool = false
  var disabled: Bool = false
  let onAction: (BotDeliveryAction) -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      if !delivery.summary.isEmpty {
        Text(verbatim: delivery.summary)
          .font(Typography.scaled(14, .medium, relativeTo: .callout))
          .foregroundStyle(Palette.ink)
      }

      // Diff 变更统计 + 分支信息
      if let files = delivery.files, let added = delivery.added, let removed = delivery.removed {
        HStack(spacing: 8) {
          if let branch, !branch.isEmpty {
            HStack(spacing: 3) {
              Image(icon: .branch).font(Typography.icon(12))
              Text(verbatim: branch).lineLimit(1)
            }
            .foregroundStyle(Palette.ink2)
          }
          Text("\(files) files")
            .foregroundStyle(Palette.ink2)
          Text("+\(added)")
            .foregroundStyle(Palette.online)
          Text("-\(removed)")
            .foregroundStyle(Palette.danger)
        }
        .font(Typography.mono(12, relativeTo: .caption))
      }

      // 自检结果
      if !delivery.checks.isEmpty {
        FlowChecksRow(checks: delivery.checks)
      }

      // ROLE.md 规则步骤条
      if !delivery.steps.isEmpty {
        VStack(alignment: .leading, spacing: 6) {
          if let rule = delivery.rule, !rule.isEmpty {
            Text(verbatim: rule)
              .font(Typography.scaled(12, relativeTo: .caption))
              .foregroundStyle(Palette.ink3)
          }
          ForEach(Array(delivery.steps.enumerated()), id: \.offset) { _, step in
            HStack(spacing: 8) {
              stepIcon(step.state)
              Text(verbatim: BotV2Labels.deliveryStepTitle(step))
                .font(Typography.scaled(13.5, step.state == .running ? .semibold : .regular, relativeTo: .footnote))
                .foregroundStyle(step.state == .failed ? Palette.danger : Palette.ink)
              Spacer()
            }
          }
        }
        .padding(10)
        .background(Palette.subtle, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
      }

      // 交付三态按钮区
      if delivery.empty == true {
        Text("No file changes to deliver.")
          .font(Typography.scaled(12.5, relativeTo: .caption))
          .foregroundStyle(Palette.ink3)
      } else if delivery.cleanedAt != nil {
        Text("Worktree cleaned up.")
          .font(Typography.scaled(12.5, relativeTo: .caption))
          .foregroundStyle(Palette.ink3)
      } else if delivery.isUnfinished {
        VStack(alignment: .leading, spacing: 8) {
          Text("Turn ended with delivery steps left unfinished.")
            .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
            .foregroundStyle(Palette.att)
          HStack(spacing: 8) {
            Button("Continue delivery") { onAction(.continue) }
              .buttonStyle(.secondary(.regular, fill: true))
              .disabled(busy || disabled)
            Button("Discard") { onAction(.discard) }
              .buttonStyle(.quiet(.regular, fill: true))
              .disabled(busy || disabled)
          }
        }
      } else if delivery.awaitsChoice {
        HStack(spacing: 8) {
          Button("Push & PR") { onAction(.pushPr) }
            .buttonStyle(.secondary(.regular, fill: true))
            .disabled(busy || disabled)
          Button("Merge") { onAction(.merge) }
            .buttonStyle(.secondary(.regular, fill: true))
            .disabled(busy || disabled)
          Button("Discard") { onAction(.discard) }
            .buttonStyle(.quiet(.regular, fill: true))
            .disabled(busy || disabled)
        }
      } else if delivery.canHold {
        Button("Hold before merging") { onAction(.hold) }
          .buttonStyle(.secondary(.regular, fill: true))
          .disabled(busy || disabled)
      } else if delivery.held == true {
        HStack(spacing: 8) {
          Text("Held before merging")
            .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
            .foregroundStyle(Palette.att)
          Spacer()
          Button("Continue") { onAction(.continue) }
            .font(Typography.scaled(13, .semibold, relativeTo: .footnote))
            .foregroundStyle(Palette.primaryInk)
            .buttonStyle(.plain)
            .disabled(busy || disabled)
        }
      } else if let choice = delivery.choice {
        Text(
          choice == .merge
            ? String(localized: "Merged into \(delivery.base ?? "base branch")")
            : choice == .pushPr
              ? String(localized: "Pushed branch for pull request")
              : String(localized: "Changes discarded")
        )
        .font(Typography.scaled(12.5, relativeTo: .caption))
        .foregroundStyle(Palette.ink3)
      }
    }
  }

  @ViewBuilder
  private func stepIcon(_ state: BotDeliveryStepState) -> some View {
    switch state {
    case .done:
      Image(icon: .checkCircle).font(Typography.icon(14)).foregroundStyle(Palette.online)
    case .running:
      DotMatrix(phase: .chase, size: 12, tint: Palette.control)
    case .failed:
      Image(icon: .xCircle).font(Typography.icon(14)).foregroundStyle(Palette.danger)
    case .todo:
      Image(icon: .circle).font(Typography.icon(13)).foregroundStyle(Palette.disabled)
    }
  }
}

private struct FlowChecksRow: View {
  let checks: [BotDeliveryCheck]

  var body: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 6) {
        ForEach(Array(checks.enumerated()), id: \.offset) { _, check in
          HStack(spacing: 4) {
            Image(icon: check.ok ? .check : .close)
              .font(Typography.icon(11, .bold))
              .foregroundStyle(check.ok ? Palette.online : Palette.danger)
            Text(verbatim: check.count.map { "\(check.name) (\($0))" } ?? check.name)
              .font(Typography.scaled(11.5, .medium, relativeTo: .caption2))
              .foregroundStyle(Palette.ink2)
          }
          .padding(.horizontal, 8)
          .padding(.vertical, 4)
          .background(check.ok ? Palette.successTint : Palette.dangerTint, in: Capsule())
        }
      }
    }
  }
}

// MARK: - 离线任务改派电脑 Sheet

struct BotMoveRequestSheet: View {
  let host: HostModel
  let bot: BotView
  let request: BotRequest
  let onMoved: (BotRequest) -> Void

  @Environment(\.dismiss) private var dismiss
  @State private var busy = false
  @State private var failure: String?

  private var candidateTargets: [BotHostTarget] {
    host.botTargets.filter { target in
      target.online && target.hostId != request.targetHostId
    }
  }

  var body: some View {
    NavigationStack {
      List {
        if candidateTargets.isEmpty {
          ContentUnavailableView(
            "No online computers available",
            image: .computer,
            description: Text("Another paired computer needs to be online to take over this task.")
          )
        } else {
          Section("Choose an online computer") {
            ForEach(candidateTargets) { target in
              Button {
                move(to: target.hostId)
              } label: {
                HStack(spacing: 10) {
                  Image(icon: .computer).font(Typography.icon(18)).foregroundStyle(Palette.iconInk)
                  VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: target.name)
                      .font(Typography.scaled(15, .medium, relativeTo: .body))
                      .foregroundStyle(Palette.ink)
                    Text(target.isSelf ? String(localized: "Home computer") : target.platform)
                      .font(Typography.scaled(12, relativeTo: .caption))
                      .foregroundStyle(Palette.ink3)
                  }
                  Spacer()
                  if busy {
                    DotMatrix(phase: .chase, size: 14, tint: Palette.control)
                  }
                }
              }
              .disabled(busy)
            }
          }
        }
      }
      .navigationTitle("Move task")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Cancel") { dismiss() }
        }
      }
      .task {
        if host.botTargets.isEmpty { await host.refreshBotTargets() }
      }
      .failureAlert($failure)
    }
    .presentationDetents([.medium])
  }

  private func move(to hostId: String?) {
    busy = true
    Task {
      defer { busy = false }
      do {
        let updated = try await host.moveBotRequest(requestId: request.id, hostId: hostId)
        onMoved(updated)
      } catch {
        failure = host.words(for: error)
      }
    }
  }
}

// MARK: - 近 7 天已完成与异常（含超时重启/失败重试）

struct BotDoneIssuesView: View {
  enum Grouping: String, CaseIterable {
    case byDay
    case byChat
  }

  let host: HostModel
  let bot: BotView

  @State private var onlyIssues = false
  @State private var grouping: Grouping = .byDay
  @State private var selectedRequest: BotRequest?

  private var recentItems: [BotRequest] {
    let cutoff = Date().timeIntervalSince1970 * 1000 - 7 * 24 * 60 * 60 * 1000
    let all = host.requests(forBot: bot.id).filter { req in
      (req.status.isTerminal || req.status == .approvalTimeout) && req.updatedAt >= cutoff
    }
    .sorted { $0.updatedAt > $1.updatedAt }
    let grouped = BotRequest.groupedAttempts(all).rows
    if onlyIssues {
      return grouped.filter { $0.status == .failed || $0.status == .approvalTimeout || $0.status == .expired }
    }
    return grouped
  }

  var body: some View {
    List {
      Section {
        HStack {
          Picker("Filter", selection: $onlyIssues) {
            Text("All").tag(false)
            Text("Not done").tag(true)
          }
          .pickerStyle(.segmented)

          Menu {
            Button {
              grouping = .byDay
            } label: {
              grouping == .byDay ? Label("By day", image: .check) : Label("By day", image: .calendar)
            }
            Button {
              grouping = .byChat
            } label: {
              grouping == .byChat ? Label("By chat", image: .check) : Label("By chat", image: .chat)
            }
          } label: {
            Image(icon: .sort)
              .font(Typography.icon(16))
              .padding(7)
              .background(Palette.subtle, in: Circle())
          }
        }
      }
      .listRowBackground(Color.clear)
      .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 4, trailing: 16))

      if recentItems.isEmpty {
        ContentUnavailableView(
          onlyIssues ? "No unfinished issues" : "Nothing in the last 7 days",
          image: .checkCircle
        )
        .listRowBackground(Color.clear)
      } else {
        ForEach(recentItems) { req in
          let badge = BotV2Labels.requestStatusLabel(req.status)
          VStack(alignment: .leading, spacing: 6) {
            Button {
              selectedRequest = req
            } label: {
              VStack(alignment: .leading, spacing: 4) {
                HStack {
                  Text(verbatim: req.title.isEmpty ? req.projectName : req.title)
                    .font(Typography.scaled(15, .medium, relativeTo: .body))
                    .foregroundStyle(Palette.ink)
                    .lineLimit(1)
                  Spacer()
                  Text(verbatim: badge.text)
                    .font(Typography.scaled(11, .semibold, relativeTo: .caption2))
                    .foregroundStyle(badge.ink)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2)
                    .background(badge.tint, in: Capsule())
                }
                Text("\(req.projectName) · \(BotV2Labels.relativeTime(req.updatedAt))")
                  .font(Typography.scaled(12.5, relativeTo: .caption))
                  .foregroundStyle(Palette.ink3)
              }
            }
            .buttonStyle(.plain)

            if req.status == .failed || req.status == .approvalTimeout {
              HStack {
                if let err = req.error, !err.isEmpty {
                  Text(verbatim: err)
                    .font(Typography.scaled(12, relativeTo: .caption))
                    .foregroundStyle(Palette.danger)
                    .lineLimit(1)
                }
                Spacer()
                Button(req.status == .approvalTimeout ? "Restart" : "Retry") {
                  Task { await host.retryPendingBotRequest(req.id) }
                }
                .font(Typography.scaled(12.5, .semibold, relativeTo: .caption))
                .foregroundStyle(Palette.primaryInk)
                .buttonStyle(.plain)
                .disabled(!host.state.isConnected)
              }
            }
          }
          .padding(.vertical, 2)
        }
      }
    }
    .listStyle(.insetGrouped)
    .navigationTitle("Last 7 days")
    .navigationBarTitleDisplayMode(.inline)
    .navigationDestination(item: $selectedRequest) { req in
      BotTaskDetailView(host: host, bot: bot, requestId: req.id)
    }
  }
}
