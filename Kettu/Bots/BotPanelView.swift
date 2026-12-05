import KettuKit
import SwiftUI

/// Dedicated detail view for a single Bot panel section (`Tasks`, `Memory`, or `Space`),
/// pushed from the three overview cards on `BotPage` or the chat menu without a redundant top switcher.
struct BotPanelView: View {
  let host: HostModel
  let botId: String
  let tab: BotPanelRoute.Tab
  @State private var showWorkRecord = false

  @Environment(AppModel.self) private var app

  init(host: HostModel, botId: String, initialTab: BotPanelRoute.Tab = .tasks) {
    self.host = host
    self.botId = botId
    self.tab = initialTab
  }

  private var bot: BotView? { host.bot(botId) }

  var body: some View {
    Group {
      if let bot {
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
        .background(Palette.app)
        .kettuNavigationTitle(Text(tab.title), subtitle: bot.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          if tab == .tasks {
            ToolbarItem(placement: .topBarTrailing) {
              Button {
                showWorkRecord = true
              } label: {
                Image(icon: .history)
              }
              .accessibilityLabel("Work record")
            }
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
