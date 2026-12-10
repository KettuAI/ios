import KettuKit
import SwiftUI

/// Floating glass bar sitting above the session composer whenever the session belongs to an active
/// Swarm (`g6-live/swarm-dock.html` & `g6-live-swarm-dock.png`). Tapping opens the Swarm panel.
struct SwarmLiveDock: View {
  let session: SessionModel
  let onOpen: () -> Void
  @State private var swarm: SwarmSessionModel

  init(session: SessionModel, onOpen: @escaping () -> Void) {
    self.session = session
    self.onOpen = onOpen
    _swarm = State(initialValue: SwarmSessionModel.of(session))
  }

  var body: some View {
    Group {
      if let snapshot = swarm.snapshot ?? session.thread?.swarm,
        snapshot.status != .done || !snapshot.activeMembers.isEmpty
      {
        dockCard(snapshot)
          .padding(.bottom, 6)
      }
    }
    .task { await swarm.follow() }
  }

  private func dockCard(_ snapshot: SwarmSnapshot) -> some View {
    let badge = snapshot.badgeSummary()
    return Button(action: onOpen) {
      HStack(spacing: 11) {
        Image(icon: .share)
          .font(Typography.icon(18))
          .foregroundStyle(Palette.control)
          .frame(width: 22)

        VStack(alignment: .leading, spacing: 2) {
          HStack(spacing: 7) {
            Text("Swarm · \(snapshot.title)")
              .font(Typography.scaled(14.5, .semibold, relativeTo: .subheadline))
              .foregroundStyle(Palette.ink)
              .lineLimit(1)
            Text("\(badge.activeCount)/\(max(badge.totalCount, 1)) active")
              .font(Typography.scaled(13, .semibold, relativeTo: .footnote).monospacedDigit())
              .foregroundStyle(badge.activeCount > 0 ? Palette.primaryInk : Palette.ink3)
              .fixedSize()
          }
          if let latest = badge.latestPost {
            HStack(spacing: 4) {
              Text(verbatim: "#\(latest.seq) @\(latest.agent):")
                .font(Typography.mono(12.5, relativeTo: .caption))
                .foregroundStyle(Palette.ink2)
                .fixedSize()
              Text(verbatim: latest.preview)
                .font(Typography.scaled(12.5, relativeTo: .caption))
                .foregroundStyle(Palette.ink3)
                .lineLimit(1)
            }
          }
        }
        Spacer(minLength: 4)
        Image(icon: .chevronRight)
          .font(Typography.icon(15))
          .foregroundStyle(Palette.faint)
      }
      .padding(.horizontal, 14)
      .padding(.vertical, 10)
      .kettuGlass(in: RoundedRectangle(cornerRadius: 20, style: .continuous), fallback: .surface)
      .overlay(
        RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(Palette.lineSubtle, lineWidth: 0.5)
      )
      .shadow(color: .black.opacity(0.06), radius: 10, y: 2)
      .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
    .buttonStyle(.plain)
    .padding(.horizontal, 12)
  }
}
