import KettuKit
import SwiftUI

/// Full Bot panel page (`Tasks` | `Memory` | `Files`) pushed from `BotPage` summary rows or `BotColumnSheet`.
struct BotPanelView: View {
  let host: HostModel
  let botId: String

  @State private var tab: BotPanelRoute.Tab
  @State private var showWorkRecord = false
  @State private var addingMemory = false
  @State private var importingSpaceFile = false

  @Environment(AppModel.self) private var app

  init(host: HostModel, botId: String, initialTab: BotPanelRoute.Tab = .tasks) {
    self.host = host
    self.botId = botId
    _tab = State(initialValue: initialTab)
  }

  private var bot: BotView? { host.bot(botId) }
  private var online: Bool { host.state.isConnected }

  private var waitingTasksCount: Int {
    guard let bot else { return 0 }
    let rows = BotRequest.groupedAttempts(host.requests(forBot: botId)).rows.filter { $0.archivedAt == nil }
    let reqWait = rows.count {
      $0.status == .waitingUser || ($0.status == .delivered && $0.awaitsDeliveryAction)
    }
    return max(bot.needsYouCount, reqWait) + (bot.channelReplies?.count ?? 0) + (bot.grantAsks?.count ?? 0)
  }

  private var activeTasksCount: Int {
    guard let bot else { return 0 }
    let rows = BotRequest.groupedAttempts(host.requests(forBot: botId)).rows.filter { $0.archivedAt == nil }
    let reqRun = rows.count { $0.status == .running || $0.status == .queued || $0.status == .received }
    return max(bot.activeCount, reqRun)
  }

  private var memoryProposalCount: Int {
    host.botMemoryProposals[botId]?.count ?? 0
  }

  var body: some View {
    Group {
      if let bot {
        VStack(spacing: 0) {
          BotAVSegmentedBar(
            selection: $tab,
            waitingTasksCount: waitingTasksCount,
            memoryProposalCount: memoryProposalCount
          )
          .padding(.horizontal, 16)
          .padding(.vertical, 9)
          .background(Palette.desk)
          .overlay(alignment: .bottom) {
            Rectangle().fill(Palette.lineSubtle).frame(height: 0.5)
          }

          Group {
            switch tab {
            case .tasks:
              BotTasksView(host: host, bot: bot)
            case .memory:
              BotMemoryView(host: host, bot: bot, addingMemory: $addingMemory)
            case .space:
              BotSpaceView(host: host, bot: bot, importingFile: $importingSpaceFile)
            }
          }
        }
        .background(Palette.desk.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .principal) {
            HStack(spacing: 7) {
              BotAvatarView(
                avatar: bot.avatar,
                size: 22,
                status: bot.status,
                unread: false,
                isPrivate: bot.isPrivate,
                offline: !online,
                host: host,
                botId: bot.id,
                fallbackName: bot.name,
                ground: Palette.desk
              )
              VStack(alignment: .leading, spacing: 0.5) {
                Text(verbatim: bot.name)
                  .font(Typography.scaled(14.5, .semibold, relativeTo: .headline))
                  .foregroundStyle(Palette.ink)
                  .lineLimit(1)
                Text(
                  verbatim: BotDisplay.statusSubtitle(
                    for: bot, host: host, waitingCount: waitingTasksCount, activeCount: activeTasksCount
                  )
                )
                .font(Typography.scaled(11, relativeTo: .caption2))
                .foregroundStyle(waitingTasksCount > 0 ? Palette.att : Palette.ink3)
                .lineLimit(1)
              }
            }
          }

          switch tab {
          case .tasks:
            ToolbarItem(placement: .topBarTrailing) {
              Button {
                showWorkRecord = true
              } label: {
                Image(icon: .history)
              }
              .accessibilityLabel("Work record")
            }
          case .memory:
            ToolbarItem(placement: .topBarTrailing) {
              Button {
                addingMemory = true
              } label: {
                Image(icon: .plus)
              }
              .disabled(!online)
              .accessibilityLabel("Add memory")
            }
          case .space:
            ToolbarItem(placement: .topBarTrailing) {
              Button {
                importingSpaceFile = true
              } label: {
                Image(icon: .plus)
              }
              .disabled(!online)
              .accessibilityLabel("Add file")
            }
          }
        }
        .navigationDestination(isPresented: $showWorkRecord) {
          BotWorkRecordView(host: host, bot: bot)
        }
      } else {
        ContentUnavailableView("Bot not found", image: .bot)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .background(Palette.desk.ignoresSafeArea())
      }
    }
  }
}

/// Centered empty-state stage shared across Bot detail deskForm pages (`Tasks`, `Memory`, `Files`).
struct BotDetailEmptyStage<Action: View>: View {
  let icon: ImageResource
  let title: Text
  var description: Text? = nil
  var footnote: Text? = nil
  @ViewBuilder var action: Action

  var body: some View {
    VStack(spacing: 0) {
      VStack(spacing: 0) {
        Image(icon: icon)
          .font(Typography.icon(23, .regular))
          .foregroundStyle(Palette.ink3)
          .frame(width: 52, height: 52)
          .hairlineCard(radius: 16)
          .padding(.bottom, 14)

        title
          .font(Typography.scaled(17, .semibold, relativeTo: .headline))
          .foregroundStyle(Palette.ink)
          .multilineTextAlignment(.center)

        if let description {
          description
            .font(Typography.scaled(14, relativeTo: .subheadline))
            .foregroundStyle(Palette.ink3)
            .multilineTextAlignment(.center)
            .frame(maxWidth: 272)
            .padding(.top, 6)
        }

        action
          .padding(.top, 16)
      }
      .padding(.top, 76)
      .padding(.bottom, 48)
      .padding(.horizontal, 20)

      if let footnote {
        footnote
          .font(Typography.scaled(12, relativeTo: .caption))
          .foregroundStyle(Palette.ink3)
          .multilineTextAlignment(.center)
          .padding(.top, 12)
          .padding(.bottom, 8)
      }
    }
    .frame(maxWidth: .infinity)
  }
}

extension BotDetailEmptyStage where Action == EmptyView {
  init(icon: ImageResource, title: Text, description: Text? = nil, footnote: Text? = nil) {
    self.init(icon: icon, title: title, description: description, footnote: footnote) {
      EmptyView()
    }
  }
}
