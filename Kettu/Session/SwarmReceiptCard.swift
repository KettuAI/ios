import KettuKit
import SwiftUI

/// Swarm receipt card anchored inside the session thread (`g4-thread/_swarm-card.html` & `swarm.html`):
/// shows Swarm title, `done/total done` progress pill, `Open Swarm` button, member list (`@name`,
/// `model · role`, live status dot), message board count, and progress bar.
struct SwarmReceiptCard: View {
  let swarm: SwarmSnapshot
  var onOpenSwarm: (() -> Void)? = nil

  private var visibleMembers: [SwarmMember] {
    let workers = swarm.workerMembers
    return workers.isEmpty ? swarm.members.filter { $0.state != .killed } : workers
  }

  private var progressText: String {
    let total = max(swarm.overview.totalCount, visibleMembers.count)
    let done = min(swarm.overview.doneCount, total)
    return String(localized: "\(done)/\(total) done")
  }

  private var fraction: Double {
    let total = max(swarm.overview.totalCount, visibleMembers.count)
    guard total > 0 else { return swarm.status == .done ? 1 : 0 }
    return min(1, max(0, Double(swarm.overview.doneCount) / Double(total)))
  }

  private var percent: Int {
    Int((fraction * 100).rounded())
  }

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
    VStack(alignment: .leading, spacing: 10) {
      // Header row: icon, title, done pill, Open Swarm button
      HStack(spacing: 8) {
        Image(icon: .share)
          .font(Typography.icon(16, .medium))
          .foregroundStyle(Palette.primaryInk)
          .accessibilityHidden(true)

        Text(verbatim: swarm.title.isEmpty ? String(localized: "Swarm") : swarm.title)
          .threadFont(15, .semibold, relativeTo: .callout)
          .foregroundStyle(Palette.ink)
          .lineLimit(1)

        Text(verbatim: progressText)
          .font(Typography.scaled(11.5, .semibold, relativeTo: .caption2).monospacedDigit())
          .foregroundStyle(swarm.status == .done ? Palette.ok : Palette.primaryInk)
          .padding(.horizontal, 8)
          .padding(.vertical, 3)
          .background(
            swarm.status == .done ? Palette.ok.opacity(0.14) : Palette.primaryBg,
            in: Capsule()
          )
          .fixedSize()

        Spacer(minLength: 4)

        if let onOpenSwarm {
          Button("Open Swarm", action: onOpenSwarm)
            .buttonStyle(.secondary(.small))
            .fixedSize()
        }
      }

      // Member roster
      if !visibleMembers.isEmpty {
        VStack(alignment: .leading, spacing: 7) {
          ForEach(visibleMembers) { member in
            memberRow(member)
          }
        }
      }

      // Progress bar + shared board footer
      VStack(alignment: .leading, spacing: 6) {
        GeometryReader { geo in
          ZStack(alignment: .leading) {
            Capsule()
              .fill(Palette.subtle)
            Capsule()
              .fill(swarm.status == .done ? Palette.ok : Palette.control)
              .frame(width: max(4, geo.size.width * fraction))
          }
        }
        .frame(height: 4)

        HStack(spacing: 6) {
          Text(
            swarm.posts.count == 1
              ? String(localized: "1 message on the shared board")
              : String(localized: "\(swarm.posts.count) messages on the shared board")
          )
          .font(Typography.scaled(12.5, relativeTo: .caption))
          .foregroundStyle(Palette.ink3)
          Spacer(minLength: 4)
          Text(verbatim: "\(percent)%")
            .font(Typography.scaled(12.5, .medium, relativeTo: .caption).monospacedDigit())
            .foregroundStyle(Palette.ink2)
        }
      }
      .padding(.top, 2)
    }
    .padding(14)
    .background(Palette.card, in: shape)
    .overlay(shape.strokeBorder(Palette.line, lineWidth: 0.5))
    .accessibilityElement(children: .contain)
    .accessibilityLabel(Text("Swarm \(swarm.title)"))
  }

  private func memberRow(_ member: SwarmMember) -> some View {
    HStack(spacing: 9) {
      statusDot(for: member)
      VStack(alignment: .leading, spacing: 1) {
        HStack(spacing: 5) {
          Text(verbatim: "@\(member.name)")
            .font(Typography.scaled(13.5, .semibold, relativeTo: .footnote))
            .foregroundStyle(Palette.ink)
          if member.quotaPaused == true {
            Text("Quota paused")
              .font(Typography.scaled(10.5, .medium, relativeTo: .caption2))
              .foregroundStyle(Palette.warning)
              .padding(.horizontal, 5)
              .padding(.vertical, 1)
              .background(Palette.warningTint, in: Capsule())
          }
        }
        let meta = [member.model, roleTitle(member.role)].compactMap(\.self).filter { !$0.isEmpty }
        if !meta.isEmpty {
          Text(verbatim: meta.joined(separator: " · "))
            .font(Typography.scaled(12, relativeTo: .caption))
            .foregroundStyle(Palette.ink3)
            .lineLimit(1)
        }
      }
      Spacer(minLength: 4)
    }
  }

  @ViewBuilder
  private func statusDot(for member: SwarmMember) -> some View {
    if member.quotaPaused == true {
      Circle().fill(Palette.warning).frame(width: 7, height: 7)
    } else if member.state == .working {
      Circle()
        .fill(Palette.control)
        .frame(width: 7, height: 7)
        .shadow(color: Palette.control.opacity(0.45), radius: 3)
    } else if member.state == .waiting {
      Circle().fill(Palette.ok).frame(width: 7, height: 7)
    } else {
      Circle().fill(Palette.ink3.opacity(0.45)).frame(width: 7, height: 7)
    }
  }

  private func roleTitle(_ role: SwarmMemberRole) -> String {
    switch role {
    case .coordinator: String(localized: "Coordinator")
    case .worker: String(localized: "Worker")
    case .verifier: String(localized: "Verifier")
    case .monitor: String(localized: "Monitor")
    }
  }
}

/// Environment action allowing thread cards (such as `SwarmReceiptCard`) to open the Swarm panel.
private struct OpenSwarmPanelKey: EnvironmentKey {
  nonisolated(unsafe) static let defaultValue: (() -> Void)? = nil
}

extension EnvironmentValues {
  var openSwarmPanel: (() -> Void)? {
    get { self[OpenSwarmPanelKey.self] }
    set { self[OpenSwarmPanelKey.self] = newValue }
  }
}

/// Clean placeholder/integration slot above the composer in `SessionScreen` where Workstream 3's
/// `SwarmLiveDock` can drop in when a Swarm is active. When no custom dock is supplied, renders a
/// compact live status pill while any member is working so active Swarms are immediately visible.
struct SwarmLiveDockSlot: View {
  let swarm: SwarmSnapshot
  var customDock: AnyView? = nil
  var onOpenSwarm: () -> Void

  var body: some View {
    if let customDock {
      customDock
    } else if swarm.status == .active {
      Button(action: onOpenSwarm) {
        HStack(spacing: 8) {
          DotMatrix(phase: .chase, size: 11, tint: Palette.control)
          Text(verbatim: swarm.title.isEmpty ? String(localized: "Swarm") : swarm.title)
            .font(Typography.scaled(13, .semibold, relativeTo: .footnote))
            .foregroundStyle(Palette.ink)
            .lineLimit(1)
          Text("\(swarm.activeCount) working")
            .font(Typography.scaled(12, relativeTo: .caption).monospacedDigit())
            .foregroundStyle(Palette.ink3)
          Spacer(minLength: 4)
          Text("Open")
            .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
            .foregroundStyle(Palette.primaryInk)
          Image(icon: .chevronRight)
            .font(Typography.icon(11))
            .foregroundStyle(Palette.primaryInk)
        }
        .padding(.horizontal, 12)
        .frame(height: 36)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Palette.line, lineWidth: 0.5))
      }
      .buttonStyle(.plain)
      .padding(.horizontal, 10)
      .padding(.bottom, 6)
    }
  }
}
