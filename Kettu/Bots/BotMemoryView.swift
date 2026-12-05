import KettuKit
import SwiftUI

/// Bot 面板 · Memory 标签页：
/// - 顶部「Waiting for you」外部待确认记忆提议卡片（同意写入 / 忽略）；
/// - 下方为该 Bot 专属共享记忆（`MemoryScope.bot(bot.id)`），支持搜索、新增、查看与编辑。
struct BotMemoryView: View {
  let host: HostModel
  let bot: BotView

  @State private var query = ""
  @State private var addingMemory = false
  @State private var busyProposalId: String?
  @State private var failure: String?

  private var memory: HostMemory { HostMemory.of(host) }
  private var scope: MemoryScope { .bot(bot.id) }
  private var online: Bool { host.state.isConnected }

  private var proposals: [BotMemoryProposal] {
    host.botMemoryProposals[bot.id] ?? []
  }

  private var entries: [MemoryEntry] {
    let raw = memory.entries(scope) ?? []
    let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    guard !trimmed.isEmpty else { return raw }
    return raw.filter {
      $0.title.lowercased().contains(trimmed)
        || $0.description.lowercased().contains(trimmed)
        || $0.body.lowercased().contains(trimmed)
    }
  }

  var body: some View {
    List {
      // 外部会话提出的待确认记忆提议
      if !proposals.isEmpty {
        Section {
          ForEach(proposals) { proposal in
            VStack(alignment: .leading, spacing: 8) {
              Text(verbatim: proposal.title)
                .font(Typography.scaled(15, .semibold, relativeTo: .callout))
                .foregroundStyle(Palette.ink)
              if !proposal.description.isEmpty {
                Text(verbatim: proposal.description)
                  .font(Typography.scaled(13.5, relativeTo: .footnote))
                  .foregroundStyle(Palette.ink2)
              }
              HStack(spacing: 8) {
                Button("Remember") {
                  answer(proposal, remember: true)
                }
                .buttonStyle(.secondary(.regular, fill: true))
                .disabled(!online || busyProposalId == proposal.id)

                Button("Skip") {
                  answer(proposal, remember: false)
                }
                .buttonStyle(.quiet(.regular, fill: true))
                .disabled(!online || busyProposalId == proposal.id)
              }
            }
            .padding(.vertical, 4)
          }
        } header: {
          HStack(spacing: 6) {
            Circle().fill(Palette.attDot).frame(width: 7, height: 7)
            Text("Waiting for you · \(proposals.count)")
              .foregroundStyle(Palette.att)
          }
        } footer: {
          Text("Proposed by external channel or group chats. Nothing enters \(bot.name)’s memory until you approve.")
        }
      }

      // 共享记忆列表
      Section {
        if memory.entries(scope) == nil && online {
          HStack {
            Spacer()
            DotMatrix(phase: .chase, size: 16, tint: Palette.ink3)
            Spacer()
          }
          .padding(.vertical, 16)
        } else if entries.isEmpty {
          VStack(spacing: 6) {
            Text(query.isEmpty ? "No shared memories yet" : "No matching memories")
              .font(Typography.scaled(14.5, .medium, relativeTo: .callout))
              .foregroundStyle(Palette.ink2)
            Text("Notes you save here are handed to \(bot.name) in every chat.")
              .font(Typography.scaled(12.5, relativeTo: .caption))
              .foregroundStyle(Palette.ink3)
              .multilineTextAlignment(.center)
          }
          .frame(maxWidth: .infinity)
          .padding(.vertical, 20)
        } else {
          ForEach(entries) { entry in
            NavigationLink {
              MemoryEntryPage(host: host, scope: scope, id: entry.id)
            } label: {
              VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: entry.title)
                  .font(Typography.scaled(15, .medium, relativeTo: .body))
                  .foregroundStyle(Palette.ink)
                  .lineLimit(1)
                if !entry.description.isEmpty {
                  Text(verbatim: entry.description)
                    .font(Typography.scaled(13, relativeTo: .footnote))
                    .foregroundStyle(Palette.ink2)
                    .lineLimit(2)
                }
                HStack(spacing: 5) {
                  MemoryWriterMark(agentId: entry.source.agentId, size: 11)
                  Text(verbatim: MemoryText.writer(entry, on: host))
                  Text(verbatim: "·")
                  Text(verbatim: BotV2Labels.relativeTime(entry.updatedAt))
                }
                .font(Typography.scaled(11.5, relativeTo: .caption2))
                .foregroundStyle(Palette.ink3)
              }
              .padding(.vertical, 3)
            }
          }
        }
      } header: {
        HStack {
          Text("Shared memory")
          Spacer()
          Button {
            addingMemory = true
          } label: {
            Label("Add", image: .plus)
              .font(Typography.scaled(12.5, .semibold, relativeTo: .caption))
          }
          .disabled(!online)
        }
      }
    }
    .listStyle(.insetGrouped)
    .scrollContentBackground(.hidden)
    .background(Palette.app)
    .searchable(text: $query, prompt: Text("Search memory"))
    .sheet(isPresented: $addingMemory) {
      NavigationStack {
        MemoryEntryPage(host: host, scope: scope, id: nil)
      }
    }
    .task {
      await memory.follow()
    }
    .task(id: "\(host.id)/\(bot.id)/\(online)") {
      guard online else { return }
      await memory.want(scope)
      await host.refreshBotMemoryProposals(bot.id)
    }
    .refreshable {
      await memory.readLayer(scope)
      await host.refreshBotMemoryProposals(bot.id)
    }
    .failureAlert($failure)
  }

  private func answer(_ proposal: BotMemoryProposal, remember: Bool) {
    busyProposalId = proposal.id
    Task {
      defer { busyProposalId = nil }
      do {
        try await host.answerBotMemoryProposal(botId: bot.id, proposal: proposal, remember: remember)
        if remember { await memory.readLayer(scope) }
      } catch {
        failure = host.words(for: error)
      }
    }
  }
}
