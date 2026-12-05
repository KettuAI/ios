import KettuKit
import SwiftUI

/// Bot 三段式工作面板：顶栏下方保留 `Tasks · Memory · Space` 原生分段切换器，
/// 从 `BotPage` 顶部的三枚指标卡或对话页顶栏面板按钮推入。
struct BotPanelView: View {
  let host: HostModel
  let botId: String
  @State private var tab: BotPanelRoute.Tab
  @State private var showWorkRecord = false

  @Environment(AppModel.self) private var app

  init(host: HostModel, botId: String, initialTab: BotPanelRoute.Tab = .tasks) {
    self.host = host
    self.botId = botId
    _tab = State(initialValue: initialTab)
  }

  private var bot: BotView? { host.bot(botId) }

  var body: some View {
    Group {
      if let bot {
        VStack(spacing: 0) {
          Picker("Panel", selection: $tab) {
            ForEach(BotPanelRoute.Tab.allCases) { item in
              Text(item.title).tag(item)
            }
          }
          .pickerStyle(.segmented)
          .padding(.horizontal, 16)
          .padding(.vertical, 8)
          .background(Palette.app)
          .overlay(alignment: .bottom) {
            Rectangle().fill(Palette.lineSubtle).frame(height: 0.5)
          }

          Group {
            switch tab {
            case .tasks:
              BotTasksView(host: host, bot: bot)
            case .memory:
              BotMemoryView(host: host, bot: bot)
            case .space:
              BotSpaceView(host: host, bot: bot)
            }
          }
        }
        .background(Palette.app)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .principal) {
            HStack(spacing: 7) {
              BotAvatarView(
                avatar: bot.avatar,
                size: 24,
                status: bot.status,
                isPrivate: bot.isPrivate,
                offline: !host.state.isConnected,
                host: host,
                botId: bot.id,
                fallbackName: bot.name,
                ground: Palette.app
              )
              Text(verbatim: bot.name)
                .font(Typography.scaled(15.5, .semibold, relativeTo: .headline))
                .foregroundStyle(Palette.ink)
                .lineLimit(1)
            }
          }
          ToolbarItem(placement: .topBarTrailing) {
            Button {
              showWorkRecord = true
            } label: {
              Image(icon: .history)
            }
            .accessibilityLabel("Work record")
          }
          ToolbarItem(placement: .topBarTrailing) {
            Button {
              app.open(.botSettings(BotSettingsRoute(hostId: host.id, botId: bot.id, tab: .role)))
            } label: {
              Image(icon: .settings)
            }
            .accessibilityLabel("Bot settings")
          }
        }
        .navigationDestination(isPresented: $showWorkRecord) {
          BotWorkRecordView(host: host, bot: bot)
        }
      } else {
        ContentUnavailableView("Bot not found", image: .bot)
      }
    }
  }
}
