import KettuKit
import SwiftUI

/// Bot 5 标签即时保存设置页（Role / Resources / Collab / Entries / Advanced），
/// 顶部配备就地可编辑的身份头（折纸头像 + 名称 + `@handle` + 简介）。
struct BotSettingsView: View {
  let host: HostModel
  let botId: String

  @Environment(AppModel.self) private var app
  @Environment(\.dismiss) private var dismiss

  @State private var tab: BotSettingsRoute.Tab
  @State private var nameDraft = ""
  @State private var handleDraft = ""
  @State private var descDraft = ""
  @State private var roleDraft = ""
  @State private var identityLoaded = false
  @State private var avatarPickerOpen = false
  @State private var addResourceOpen = false
  @State private var newWebhookOpen = false
  @State private var deleteSheetOpen = false
  @State private var newWebhookSecret: BotWebhookSecretResult?
  @State private var fullAccessConfirm: (grant: BotGrant, apply: () -> Void)?
  @State private var moveHomeTarget: BotHostTarget?
  @State private var movingHome = false
  @State private var exporting = false
  @State private var exportedURL: URL?
  @State private var failure: String?

  init(host: HostModel, botId: String, initialTab: BotSettingsRoute.Tab = .role) {
    self.host = host
    self.botId = botId
    _tab = State(initialValue: initialTab)
  }

  private var bot: BotView? { host.bot(botId) }
  private var online: Bool { host.state.isConnected }

  var body: some View {
    Group {
      if let bot {
        VStack(spacing: 0) {
          tabStrip
          Form {
            // 顶部就地身份头（所有标签通用或 Role 顶部突出展示）
            if tab == .role {
              identityHeaderSection(bot)
              roleSection(bot)
            } else if tab == .resources {
              resourcesSection(bot)
            } else if tab == .collab {
              collabSection(bot)
            } else if tab == .entries {
              entriesSection(bot)
            } else {
              advancedSection(bot)
            }
          }
          .scrollContentBackground(.hidden)
          .background(Palette.app)
        }
        .background(Palette.app)
        .navigationTitle(bot.name)
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { syncDrafts(from: bot) }
        .onChange(of: bot.updatedAt) { _, _ in
          if !identityLoaded { syncDrafts(from: bot) }
        }
        .task(id: "\(host.id)/\(online)") {
          guard online else { return }
          async let t: Void = host.refreshBotTargets()
          async let s: Void = host.refreshSshServers()
          _ = await (t, s)
        }
        .sheet(isPresented: $avatarPickerOpen) {
          BotAvatarPickerSheet(
            initialAvatar: bot.avatar,
            botName: bot.name,
            host: host,
            botId: bot.id
          ) { picked in
            saveChanges(BotChanges(avatar: picked))
          }
        }
        .sheet(isPresented: $addResourceOpen) {
          BotAddResourceSheet(host: host, existing: bot.effectiveGrants) { added in
            let merged = BotGrant.merging(bot.effectiveGrants, with: added)
            saveChanges(BotChanges(grants: merged))
          }
        }
        .sheet(isPresented: $newWebhookOpen) {
          BotNewWebhookSheet(host: host, bot: bot) { secret in
            newWebhookSecret = secret
          }
        }
        .sheet(item: $newWebhookSecret) { result in
          BotWebhookSecretSheet(result: result)
        }
        .sheet(isPresented: $deleteSheetOpen) {
          BotDeleteSheet(host: host, bot: bot) {
            dismiss()
          }
        }
        .alert(
          "Grant Full access?",
          isPresented: Binding(get: { fullAccessConfirm != nil }, set: { if !$0 { fullAccessConfirm = nil } })
        ) {
          Button("Allow Full access", role: .destructive) {
            let fn = fullAccessConfirm?.apply
            fullAccessConfirm = nil
            fn?()
          }
          Button("Cancel", role: .cancel) { fullAccessConfirm = nil }
        } message: {
          Text(
            "Full access lets \(bot.name) edit files and run commands on \(fullAccessConfirm?.grant.displayName ?? "this resource") without routine confirmation prompts."
          )
        }
        .alert(
          "Move \(bot.name) to \(moveHomeTarget?.name ?? "")?",
          isPresented: Binding(get: { moveHomeTarget != nil }, set: { if !$0 { moveHomeTarget = nil } })
        ) {
          Button("Move computer") {
            if let target = moveHomeTarget, let targetId = target.hostId {
              performMoveHome(to: targetId)
            }
            moveHomeTarget = nil
          }
          Button("Cancel", role: .cancel) { moveHomeTarget = nil }
        } message: {
          Text(
            "All chats, memory, workspace files, and configuration will move to \(moveHomeTarget?.name ?? "the other computer"). Make sure no active tasks are running."
          )
        }
        .failureAlert($failure)
      } else {
        ContentUnavailableView("Bot not found", image: .bot)
      }
    }
  }

  // MARK: - 5 标签胶囊导航条

  private var tabStrip: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 6) {
        ForEach(BotSettingsRoute.Tab.allCases) { item in
          let active = tab == item
          Button {
            withAnimation(.snappy(duration: 0.2)) { tab = item }
          } label: {
            HStack(spacing: 5) {
              Image(icon: item.icon).font(Typography.icon(13.5, active ? .semibold : .regular))
              Text(item.title)
                .font(Typography.scaled(13, active ? .semibold : .medium, relativeTo: .footnote))
            }
            .foregroundStyle(active ? Palette.primaryInk : Palette.ink2)
            .padding(.horizontal, 12)
            .padding(.vertical, 7)
            .background(active ? Palette.primaryBg : Palette.card, in: Capsule())
            .overlay {
              Capsule().strokeBorder(active ? Palette.control.opacity(0.3) : Palette.line, lineWidth: 0.5)
            }
          }
          .buttonStyle(.plain)
        }
      }
      .padding(.horizontal, 16)
      .padding(.vertical, 9)
    }
    .background(Palette.app)
    .overlay(alignment: .bottom) {
      Rectangle().fill(Palette.lineSubtle).frame(height: 0.5)
    }
  }

  // MARK: - 1. Role 标签（身份头 + ROLE.md + Agent/Model + 新对话级别）

  private func identityHeaderSection(_ bot: BotView) -> some View {
    let dirty = nameDraft != bot.name || handleDraft != bot.handle || descDraft != bot.description
    return Section("Identity") {
      HStack(spacing: 14) {
        Button {
          avatarPickerOpen = true
        } label: {
          BotAvatarView(
            avatar: bot.avatar,
            size: 56,
            status: bot.status,
            isPrivate: bot.isPrivate,
            host: host,
            botId: bot.id,
            fallbackName: bot.name,
            ground: Palette.card
          )
          .overlay(alignment: .bottomTrailing) {
            Image(icon: .edit)
              .font(Typography.icon(10, .bold))
              .foregroundStyle(.white)
              .padding(4)
              .background(Palette.ink, in: Circle())
              .offset(x: 3, y: 3)
          }
        }
        .buttonStyle(.plain)
        .disabled(!online)

        VStack(alignment: .leading, spacing: 6) {
          TextField("Bot name", text: $nameDraft)
            .font(Typography.scaled(16, .semibold, relativeTo: .headline))
          HStack(spacing: 2) {
            Text(verbatim: "@").foregroundStyle(Palette.ink3)
            TextField("handle", text: $handleDraft)
              .textInputAutocapitalization(.never)
              .autocorrectionDisabled()
              .font(Typography.mono(13.5, relativeTo: .footnote))
              .foregroundStyle(Palette.ink2)
          }
        }
      }
      .padding(.vertical, 2)

      TextField("One-line summary", text: $descDraft, axis: .vertical)
        .lineLimit(1...3)

      if dirty {
        Button("Save identity") {
          saveChanges(
            BotChanges(
              name: nameDraft.trimmingCharacters(in: .whitespacesAndNewlines),
              handle: handleDraft.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(),
              description: descDraft.trimmingCharacters(in: .whitespacesAndNewlines)
            ))
        }
        .disabled(!online || nameDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
      }
    }
  }

  private func roleSection(_ bot: BotView) -> some View {
    let agents = host.botAgentChoices
    let roleDirty = roleDraft != bot.roleMarkdown
    return Group {
      Section {
        TextField("Describe responsibilities, conventions, and code delivery rules…", text: $roleDraft, axis: .vertical)
          .font(Typography.mono(13.5, relativeTo: .footnote))
          .lineLimit(6...14)

        if roleDirty {
          Button("Save ROLE.md") {
            saveChanges(BotChanges(roleMarkdown: roleDraft))
          }
          .disabled(!online)
        }
      } header: {
        HStack {
          Text("ROLE.md")
          Spacer()
          if let changedAt = bot.roleChangedAt {
            Text("Updated \(BotV2Labels.relativeTime(changedAt))")
              .font(.caption2)
              .textCase(nil)
              .foregroundStyle(Palette.ink3)
          }
        }
      } footer: {
        Text("Include a Delivery section if you want \(bot.name) to push, open PRs, or merge automatically.")
      }

      Section("Coordinator runtime") {
        Picker(
          "Agent",
          selection: Binding(
            get: { bot.agentId },
            set: { saveChanges(BotChanges(agentId: $0, clearModel: true, clearEffort: true)) }
          )
        ) {
          ForEach(agents) { ag in
            Text(verbatim: ag.name).tag(ag.id)
          }
          if !agents.contains(where: { $0.id == bot.agentId }) {
            Text(verbatim: host.agentName(bot.agentId)).tag(bot.agentId)
          }
        }
        .disabled(!online)

        if let modelOpt = host.agentOptions.first(where: { $0.agentId == bot.agentId })?.config.first(where: {
          $0.category == .model && !$0.isBoolean
        }),
          let choices = modelOpt.choices, !choices.isEmpty
        {
          Picker(
            "Model",
            selection: Binding(
              get: { bot.model ?? "" },
              set: { val in
                if val.isEmpty {
                  saveChanges(BotChanges(clearModel: true))
                } else {
                  saveChanges(BotChanges(model: val))
                }
              }
            )
          ) {
            Text("Agent default").tag("")
            ForEach(choices, id: \.value) { opt in
              Text(verbatim: opt.name).tag(opt.value)
            }
          }
          .disabled(!online)
        }

        Picker(
          "Default chat level",
          selection: Binding(
            get: { bot.chatLevel ?? BotView.defaultChatLevel },
            set: { saveChanges(BotChanges(chatLevel: $0)) }
          )
        ) {
          ForEach(BotGrantLevel.allCases, id: \.self) { lvl in
            Text(verbatim: BotV2Labels.grantLevelTitle(lvl)).tag(lvl)
          }
        }
        .disabled(!online)
      }
    }
  }

  // MARK: - 2. Resources 标签（统一资源授权：项目/文件夹/整机/SSH）

  private func resourcesSection(_ bot: BotView) -> some View {
    let grants = bot.effectiveGrants
    let hostGrants = grants.filter {
      if case .ssh = $0 { return false }
      return true
    }
    let sshGrants = grants.filter {
      if case .ssh = $0 { return true }
      return false
    }

    return Group {
      Section {
        Button {
          addResourceOpen = true
        } label: {
          Label("Add project, folder, computer, or SSH…", image: .plusCircle)
            .foregroundStyle(Palette.primaryInk)
        }
        .disabled(!online)
      }

      Section("Projects, folders & computers (\(hostGrants.count))") {
        if hostGrants.isEmpty {
          Text("No projects or computers granted yet. \(bot.name) will ask you in chat before touching anything.")
            .font(Typography.scaled(13, relativeTo: .footnote))
            .foregroundStyle(Palette.ink3)
        } else {
          ForEach(hostGrants) { grant in
            grantRow(grant, bot: bot)
          }
        }
      }

      Section("Managed SSH servers (\(sshGrants.count))") {
        if sshGrants.isEmpty {
          Text("No SSH servers granted.")
            .font(Typography.scaled(13, relativeTo: .footnote))
            .foregroundStyle(Palette.ink3)
        } else {
          ForEach(sshGrants) { grant in
            grantRow(grant, bot: bot)
          }
        }
      }
    }
  }

  private func grantRow(_ grant: BotGrant, bot: BotView) -> some View {
    HStack(spacing: 10) {
      Image(icon: grantIcon(grant))
        .font(Typography.icon(16))
        .foregroundStyle(Palette.iconInk)
      VStack(alignment: .leading, spacing: 2) {
        Text(verbatim: grant.displayName)
          .font(Typography.scaled(14.5, .medium, relativeTo: .callout))
          .foregroundStyle(Palette.ink)
          .lineLimit(1)
        Text(verbatim: grantSubtitle(grant))
          .font(Typography.scaled(12, relativeTo: .caption))
          .foregroundStyle(Palette.ink3)
          .lineLimit(1)
      }
      Spacer(minLength: 6)

      switch grant {
      case .ssh(_, _, let lvl):
        Menu {
          ForEach(BotSshGrantLevel.allCases, id: \.self) { option in
            Button {
              updateGrant(grant.withSshLevel(option), in: bot)
            } label: {
              if option == lvl {
                Label(BotV2Labels.sshLevelTitle(option), image: .check)
              } else {
                Text(verbatim: BotV2Labels.sshLevelTitle(option))
              }
            }
          }
          Divider()
          Button("Remove", role: .destructive) { removeGrant(grant, from: bot) }
        } label: {
          BotSshLevelPill(level: lvl)
        }
        .disabled(!online)

      case .project(_, _, _, _, let lvl), .folder(_, _, _, _, let lvl), .computer(_, _, let lvl):
        Menu {
          ForEach(BotGrantLevel.allCases, id: \.self) { option in
            Button {
              if option == .full && lvl != .full {
                fullAccessConfirm = (grant: grant, apply: { updateGrant(grant.withLevel(.full), in: bot) })
              } else {
                updateGrant(grant.withLevel(option), in: bot)
              }
            } label: {
              if option == lvl {
                Label(BotV2Labels.grantLevelTitle(option), image: .check)
              } else {
                Text(verbatim: BotV2Labels.grantLevelTitle(option))
              }
            }
          }
          Divider()
          Button("Remove", role: .destructive) { removeGrant(grant, from: bot) }
        } label: {
          BotGrantLevelPill(level: lvl, compact: true)
        }
        .disabled(!online)
      }
    }
    .swipeActions(edge: .trailing) {
      Button("Remove", role: .destructive) {
        removeGrant(grant, from: bot)
      }
      .disabled(!online)
    }
  }

  private func grantIcon(_ grant: BotGrant) -> ImageResource {
    switch grant {
    case .project: .folder
    case .folder: .folderOpen
    case .computer: .computer
    case .ssh: .server
    }
  }

  private func grantSubtitle(_ grant: BotGrant) -> String {
    switch grant {
    case .project(let hId, let hName, let path, _, _):
      "\(hName ?? (hId == nil ? host.displayName : hId ?? "")) · \(path)"
    case .folder(let hId, let hName, let path, _, _):
      "Folder · \(hName ?? (hId == nil ? host.displayName : hId ?? "")) · \(path)"
    case .computer:
      String(localized: "Whole computer · all projects")
    case .ssh(let serverId, _, _):
      host.sshServers.first { $0.id == serverId }?.endpoint ?? serverId
    }
  }

  private func updateGrant(_ next: BotGrant, in bot: BotView) {
    let merged = BotGrant.merging(bot.effectiveGrants, with: [next])
    saveChanges(BotChanges(grants: merged))
  }

  private func removeGrant(_ target: BotGrant, from bot: BotView) {
    let remaining = bot.effectiveGrants.filter { $0.id != target.id }
    saveChanges(BotChanges(grants: remaining))
  }

  // MARK: - 3. Collab 标签（交活、私密开关、例外白名单与近期工单）

  private func collabSection(_ bot: BotView) -> some View {
    let collab = bot.collab ?? .standard
    let otherBots = host.bots.filter { $0.id != bot.id }
    return Group {
      Section {
        Toggle(
          "Accept handoffs from other Bots",
          isOn: Binding(
            get: { collab.acceptHandoffs },
            set: { val in
              var next = collab
              next.acceptHandoffs = val
              saveChanges(BotChanges(collab: next))
            }
          )
        )
        .disabled(!online)

        Toggle(
          "Private Bot",
          isOn: Binding(
            get: { collab.isPrivate },
            set: { val in
              var next = collab
              next.isPrivate = val
              saveChanges(BotChanges(collab: next))
            }
          )
        )
        .disabled(!online)
      } footer: {
        Text("Private Bots stay hidden from other Bots and only accept private owner chats (no groups or webhooks).")
      }

      if collab.isPrivate && !otherBots.isEmpty {
        Section {
          ForEach(otherBots) { peer in
            let allowed = collab.exceptions.contains(peer.id)
            Button {
              var next = collab
              if allowed {
                next.exceptions.removeAll { $0 == peer.id }
              } else {
                next.exceptions.append(peer.id)
              }
              saveChanges(BotChanges(collab: next))
            } label: {
              HStack(spacing: 10) {
                BotAvatarView(avatar: peer.avatar, size: 28, host: host, botId: peer.id, fallbackName: peer.name)
                Text(verbatim: peer.name).foregroundStyle(Palette.ink)
                Spacer()
                if allowed {
                  Image(icon: .check).foregroundStyle(Palette.primaryInk)
                }
              }
            }
            .disabled(!online)
          }
        } header: {
          Text("Handoff exceptions")
        } footer: {
          Text("Bots selected here may still hand work to \(bot.name) when you ask them directly.")
        }
      }

      if let handoffs = bot.handoffs, !handoffs.isEmpty {
        Section("Recent handoffs") {
          ForEach(handoffs) { h in
            VStack(alignment: .leading, spacing: 3) {
              HStack {
                Text(verbatim: h.title.isEmpty ? String(localized: "Handed-off task") : h.title)
                  .font(Typography.scaled(14.5, .medium, relativeTo: .callout))
                Spacer()
                BotMiniTag(verbatim: h.status.rawValue.capitalized)
              }
              Text(verbatim: BotV2Labels.relativeTime(h.createdAt))
                .font(Typography.scaled(12, relativeTo: .caption))
                .foregroundStyle(Palette.ink3)
            }
          }
        }
      }
    }
  }

  // MARK: - 4. Entries 标签（一对一渠道、共享渠道、Webhooks）

  private func entriesSection(_ bot: BotView) -> some View {
    let locale = WorkflowLocale.code
    let webhooks = bot.webhooks ?? []
    return Group {
      Section {
        if host.botChannels.isEmpty {
          Text(
            "No chat channel plugins installed on \(host.displayName). Install Telegram, Feishu, or GitHub plugins from Marketplace."
          )
          .font(Typography.scaled(13, relativeTo: .footnote))
          .foregroundStyle(Palette.ink3)
        } else {
          ForEach(host.botChannels) { channel in
            let isOneToOne = channel.effectiveMode == .connections
            let conn = channel.connection(for: bot.id)
            let enabled = bot.binding(for: channel.channelKey)?.enabled == true
            NavigationLink {
              BotChannelEntryPage(host: host, botId: bot.id, channelKey: channel.channelKey)
            } label: {
              HStack(spacing: 10) {
                BotPluginIconTile(channel: channel, size: 34, cornerRadius: 9)
                VStack(alignment: .leading, spacing: 2) {
                  Text(verbatim: channel.shownTitle(locale: locale))
                    .font(Typography.scaled(15, .medium, relativeTo: .body))
                  if isOneToOne {
                    Text(
                      verbatim: conn?.identity?.label
                        ?? (conn?.set.isEmpty == false
                          ? String(localized: "Configured") : String(localized: "Not connected"))
                    )
                    .font(Typography.scaled(12, relativeTo: .caption))
                    .foregroundStyle(Palette.ink3)
                  } else {
                    Text(enabled ? String(localized: "Shared app · Active") : String(localized: "Shared app · Off"))
                      .font(Typography.scaled(12, relativeTo: .caption))
                      .foregroundStyle(Palette.ink3)
                  }
                }
                Spacer()
                if enabled {
                  Circle().fill(Palette.online).frame(width: 7, height: 7)
                }
              }
            }
          }
        }
      } header: {
        Text("Chat channels")
      }

      Section {
        ForEach(webhooks) { hook in
          NavigationLink {
            BotWebhookDetailPage(host: host, botId: bot.id, webhookId: hook.id)
          } label: {
            HStack {
              VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: hook.name)
                  .font(Typography.scaled(15, .medium, relativeTo: .body))
                Text(verbatim: hook.project?.name ?? String(localized: "Bot workspace"))
                  .font(Typography.scaled(12, relativeTo: .caption))
                  .foregroundStyle(Palette.ink3)
              }
              Spacer()
              BotGrantLevelPill(level: hook.maxLevel, compact: true)
              if !hook.enabled {
                BotMiniTag("Off")
              }
            }
          }
        }

        Button {
          newWebhookOpen = true
        } label: {
          Label("New webhook…", image: .plusCircle)
            .foregroundStyle(Palette.primaryInk)
        }
        .disabled(!online || bot.isPrivate)
      } header: {
        Text("Webhooks (\(webhooks.count))")
      } footer: {
        if bot.isPrivate {
          Text("Private Bots do not accept webhooks. Turn off Private Bot under Collab to add one.")
        } else if bot.webhookBaseUrl == nil {
          Text("Sign in to a Kettu account on \(host.displayName) to receive external webhook calls.")
        }
      }
    }
  }

  // MARK: - 5. Advanced 标签（通知、限额、换主电脑、暂停、导出、删除）

  private func advancedSection(_ bot: BotView) -> some View {
    let notify = bot.notify ?? .standard
    let otherOnlineTargets = host.botTargets.filter { !$0.isSelf && $0.online && $0.hostId != nil }
    return Group {
      Section("Notifications") {
        Toggle(
          "Waiting for approval",
          isOn: Binding(
            get: { notify.waiting },
            set: {
              var n = notify; n.waiting = $0; saveChanges(BotChanges(notify: n))
            }
          )
        )
        Toggle(
          "Task finished",
          isOn: Binding(
            get: { notify.done },
            set: {
              var n = notify; n.done = $0; saveChanges(BotChanges(notify: n))
            }
          )
        )
        Toggle(
          "Task failed",
          isOn: Binding(
            get: { notify.failed },
            set: {
              var n = notify; n.failed = $0; saveChanges(BotChanges(notify: n))
            }
          )
        )
      }
      .disabled(!online)

      Section("Guardrails & limits") {
        Stepper(
          "Max concurrent: \(bot.limits.maxConcurrent)",
          value: Binding(
            get: { bot.limits.maxConcurrent },
            set: {
              var l = bot.limits; l.maxConcurrent = $0; saveChanges(BotChanges(limits: l))
            }
          ),
          in: 1...10
        )
        Stepper(
          "Daily limit: \(bot.limits.maxDaily)",
          value: Binding(
            get: { bot.limits.maxDaily },
            set: {
              var l = bot.limits; l.maxDaily = $0; saveChanges(BotChanges(limits: l))
            }
          ),
          in: 5...200,
          step: 5
        )
        Stepper(
          "Time limit: \(bot.limits.timeLimitMinutes) min",
          value: Binding(
            get: { bot.limits.timeLimitMinutes },
            set: {
              var l = bot.limits; l.timeLimitMinutes = $0; saveChanges(BotChanges(limits: l))
            }
          ),
          in: 15...240,
          step: 15
        )
      }
      .disabled(!online)

      Section("Home computer") {
        LabeledContent("Lives on", value: host.displayName)
        if !otherOnlineTargets.isEmpty {
          Menu {
            ForEach(otherOnlineTargets) { target in
              Button(target.name) {
                moveHomeTarget = target
              }
            }
          } label: {
            HStack {
              if movingHome { DotMatrix(phase: .chase, size: 14, tint: Palette.primaryInk) } else { Image(icon: .swap) }
              Text("Move to another computer…")
            }
          }
          .disabled(!online || movingHome || bot.activeCount > 0)
        }
      }

      Section("Lifecycle") {
        Button {
          host.setBotPaused(bot.id, paused: !bot.paused)
        } label: {
          Label(bot.paused ? "Resume \(bot.name)" : "Pause \(bot.name)", image: bot.paused ? .play : .pause)
        }
        .disabled(!online)

        if let exportedURL {
          ShareLink(item: exportedURL) {
            Label("Share .zip archive", image: .share)
          }
        } else {
          Button {
            exportBot(bot)
          } label: {
            HStack {
              if exporting {
                DotMatrix(phase: .chase, size: 14, tint: Palette.primaryInk)
              } else {
                Image(icon: .download)
              }
              Text(exporting ? "Exporting .zip…" : "Export Bot (.zip)")
            }
          }
          .disabled(!online || exporting)
        }

        Button("Delete \(bot.name)…", role: .destructive) {
          deleteSheetOpen = true
        }
        .disabled(!online)
      }
    }
  }

  // MARK: - 操作方法

  private func syncDrafts(from bot: BotView) {
    nameDraft = bot.name
    handleDraft = bot.handle
    descDraft = bot.description
    roleDraft = bot.roleMarkdown
    identityLoaded = true
  }

  private func saveChanges(_ changes: BotChanges) {
    Task {
      do {
        _ = try await host.updateBot(botId, changes: changes)
      } catch {
        failure = host.words(for: error)
      }
    }
  }

  private func exportBot(_ bot: BotView) {
    exporting = true
    Task {
      defer { exporting = false }
      do {
        let res = try await host.exportBot(bot.id)
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(res.fileName)
        try res.data.write(to: url, options: .atomic)
        exportedURL = url
      } catch {
        failure = host.words(for: error)
      }
    }
  }

  private func performMoveHome(to hostId: String) {
    movingHome = true
    Task {
      defer { movingHome = false }
      do {
        try await host.moveBotHome(botId, toHostId: hostId)
        dismiss()
      } catch {
        failure = host.words(for: error)
      }
    }
  }
}

// MARK: - 双分段添加资源 Sheet（Projects & Computers / SSH Servers）

struct BotAddResourceSheet: View {
  enum Kind: String, CaseIterable {
    case computers
    case ssh
  }

  let host: HostModel
  let existing: [BotGrant]
  let onAdd: ([BotGrant]) -> Void

  @Environment(\.dismiss) private var dismiss
  @State private var kind: Kind = .computers
  @State private var level: BotGrantLevel = .commands
  @State private var sshLevel: BotSshGrantLevel = .read
  @State private var selectedGrants: [BotGrant] = []
  @State private var folderHostId: String? = nil
  @State private var folderPath = ""
  @State private var checkingFolder = false
  @State private var folderError: String?

  var body: some View {
    NavigationStack {
      VStack(spacing: 0) {
        Picker("Resource type", selection: $kind) {
          Text("Projects & Computers").tag(Kind.computers)
          Text("SSH Servers").tag(Kind.ssh)
        }
        .pickerStyle(.segmented)
        .padding(.horizontal, 16)
        .padding(.vertical, 10)

        List {
          if kind == .computers {
            Section("Grant level for added items") {
              Picker("Level", selection: $level) {
                ForEach(BotGrantLevel.allCases, id: \.self) { lvl in
                  Text(verbatim: BotV2Labels.grantLevelTitle(lvl)).tag(lvl)
                }
              }
            }

            ForEach(host.botTargets) { target in
              Section(target.isSelf ? "\(target.name) (Home)" : target.name) {
                let compGrant = BotGrant.computer(hostId: target.hostId, hostName: target.name, level: level)
                selectRow(title: String(localized: "Whole computer (all projects)"), icon: .computer, grant: compGrant)

                ForEach(target.projects) { proj in
                  let pGrant = BotGrant.project(
                    hostId: target.hostId, hostName: target.name, path: proj.path, name: proj.name, level: level)
                  selectRow(title: proj.name, subtitle: proj.path, icon: .folder, grant: pGrant)
                }
              }
            }

            Section {
              if host.botTargets.count > 1 {
                Picker("Computer", selection: $folderHostId) {
                  ForEach(host.botTargets) { t in
                    Text(verbatim: t.name).tag(t.hostId)
                  }
                }
              }
              TextField("/absolute/path/to/folder", text: $folderPath)
                .font(Typography.mono(13.5, relativeTo: .footnote))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
              if let folderError {
                Text(verbatim: folderError)
                  .font(Typography.scaled(12, relativeTo: .caption))
                  .foregroundStyle(Palette.danger)
              }
              Button {
                addCheckedFolder()
              } label: {
                HStack {
                  if checkingFolder {
                    DotMatrix(phase: .chase, size: 13, tint: Palette.primaryInk)
                  } else {
                    Image(icon: .folderAdd)
                  }
                  Text("Verify & add folder")
                }
              }
              .disabled(checkingFolder || folderPath.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            } header: {
              Text("Extra folder (outside sidebar projects)")
            }
          } else {
            Section("SSH access level") {
              Picker("SSH level", selection: $sshLevel) {
                Text("Read-only").tag(BotSshGrantLevel.read)
                Text("Run commands").tag(BotSshGrantLevel.exec)
              }
              .pickerStyle(.segmented)
            }

            Section("Managed SSH servers") {
              if host.sshServers.isEmpty {
                Text("No Kettu-managed SSH servers configured on \(host.displayName).")
                  .font(Typography.scaled(13, relativeTo: .footnote))
                  .foregroundStyle(Palette.ink3)
              } else {
                ForEach(host.sshServers) { srv in
                  let grant = BotGrant.ssh(
                    serverId: srv.id,
                    name: srv.alias.isEmpty ? srv.endpoint : srv.alias,
                    level: sshLevel)
                  selectRow(
                    title: srv.alias.isEmpty ? srv.host : srv.alias,
                    subtitle: srv.endpoint + (srv.tier == .production ? " · Production" : ""),
                    icon: .server,
                    grant: grant
                  )
                }
              }
            }
          }
        }
        .listStyle(.insetGrouped)
      }
      .navigationTitle("Add resources")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Cancel") { dismiss() }
        }
        ToolbarItem(placement: .confirmationAction) {
          Button("Add (\(selectedGrants.count))") {
            onAdd(selectedGrants)
            dismiss()
          }
          .disabled(selectedGrants.isEmpty)
        }
      }
      .task {
        async let t: Void = host.refreshBotTargets()
        async let s: Void = host.refreshSshServers()
        _ = await (t, s)
      }
    }
    .presentationDetents([.large])
  }

  private func selectRow(title: String, subtitle: String? = nil, icon: ImageResource, grant: BotGrant) -> some View {
    let picked = selectedGrants.contains { $0.id == grant.id }
    let already = existing.contains { $0.id == grant.id }
    return Button {
      if picked {
        selectedGrants.removeAll { $0.id == grant.id }
      } else {
        selectedGrants.append(grant)
      }
    } label: {
      HStack(spacing: 10) {
        Image(icon: icon).font(Typography.icon(16)).foregroundStyle(Palette.iconInk)
        VStack(alignment: .leading, spacing: 2) {
          Text(verbatim: title).foregroundStyle(Palette.ink).lineLimit(1)
          if let subtitle {
            Text(verbatim: subtitle)
              .font(Typography.scaled(11.5, relativeTo: .caption2))
              .foregroundStyle(Palette.ink3)
              .lineLimit(1)
          }
        }
        Spacer()
        if picked {
          Image(icon: .checkCircle).foregroundStyle(Palette.primaryInk)
        } else if already {
          BotMiniTag("Granted")
        }
      }
    }
    .buttonStyle(.plain)
  }

  private func addCheckedFolder() {
    let trimmed = folderPath.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return }
    checkingFolder = true
    folderError = nil
    Task {
      defer { checkingFolder = false }
      do {
        let res = try await host.checkBotFolder(hostId: folderHostId, path: trimmed)
        switch res {
        case .ok(let normalizedPath, let name):
          let hostName = host.botTargets.first { $0.hostId == folderHostId }?.name ?? host.displayName
          let grant = BotGrant.folder(
            hostId: folderHostId, hostName: hostName, path: normalizedPath, name: name, level: level)
          if !selectedGrants.contains(where: { $0.id == grant.id }) {
            selectedGrants.append(grant)
          }
          folderPath = ""
        case .denied(_, let reason):
          folderError = reason.isEmpty ? String(localized: "This folder cannot be granted.") : reason
        }
      } catch {
        folderError = host.words(for: error)
      }
    }
  }
}
