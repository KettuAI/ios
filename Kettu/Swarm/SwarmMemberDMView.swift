import KettuKit
import SwiftUI

/// Direct-message conversation view for a Swarm member (`g6-live/swarm-dm.html` & `swarm-removed.html`):
/// Shows Coordinator's brief at top, live member activity/messages, a `Direct message · @member`
/// banner with fixed model and `Request model switch`, and a read-only `Back to Coordinator` bar
/// for permanently removed (`killed`) members.
struct SwarmMemberDMView: View {
  let session: SessionModel
  let snapshot: SwarmSnapshot
  let member: SwarmMember
  let onRequestModelSwitch: () -> Void
  let onBackToCoordinator: () -> Void

  @State private var draft = ""
  @State private var sending = false
  @State private var sentDirectMessages: [SentDM] = []
  @State private var sendError: String?

  private struct SentDM: Identifiable {
    let id = UUID()
    let text: String
    let at = Date.now
  }

  private var host: HostModel { session.host }
  private var isRemoved: Bool { member.state == .killed }

  private var briefPost: SwarmPost? {
    snapshot.posts.first { post in
      (post.kind == .brief && (post.mentions.contains(member.name.lowercased()) || post.agent == member.name))
        || (post.agent == "coordinator" && post.mentions.contains(member.name.lowercased()))
    }
  }

  private var memberPosts: [SwarmPost] {
    snapshot.posts.filter { $0.agent.lowercased() == member.name.lowercased() }
  }

  private var navSubtitle: String {
    if isRemoved {
      return "\(member.role.displayTitle) \u{00B7} \(String(localized: "Removed")) \u{00B7} \(snapshot.title)"
    }
    return "\(member.role.displayTitle) \u{00B7} \(member.workspaceMode.displayTitle) \u{00B7} \(snapshot.title)"
  }

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 14) {
        if let brief = briefPost {
          briefCard(seq: brief.seq, text: brief.text)
        } else if let summary = member.summary, !summary.isEmpty {
          briefCard(seq: nil, text: summary)
        }

        ForEach(memberPosts) { post in
          VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
              Text(verbatim: "#\(post.seq)")
                .font(Typography.mono(12, relativeTo: .caption, weight: .medium))
                .foregroundStyle(Palette.ink3)
              if post.kind == .done { Pill("Done", tone: .ok) }
              if post.kind == .stall { Pill("Stall", tone: .warn) }
              Spacer(minLength: 0)
            }
            MarkdownText(markdown: post.text, projectPath: session.folder)
          }
          .padding(14)
          .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
          .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Palette.lineSubtle, lineWidth: 0.5))
        }

        ForEach(sentDirectMessages) { message in
          VStack(alignment: .trailing, spacing: 4) {
            Text(verbatim: message.text)
              .font(Typography.body)
              .foregroundStyle(Palette.ink)
              .padding(.horizontal, 14)
              .padding(.vertical, 10)
              .background(Palette.subtle, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
              .frame(maxWidth: .infinity, alignment: .trailing)
            HStack(spacing: 4) {
              Image(icon: .lock).font(Typography.icon(11))
              Text("Direct message · only @\(member.name) sees it")
            }
            .font(Typography.scaled(11.5, relativeTo: .caption2))
            .foregroundStyle(Palette.ink3)
          }
        }

        if member.state == .working {
          HStack(spacing: 8) {
            DotMatrix(phase: .chase, size: 13, tint: Palette.fox)
            Text("@\(member.name) is working…")
              .font(Typography.scaled(13.5, relativeTo: .footnote))
              .foregroundStyle(Palette.ink3)
          }
          .padding(.top, 4)
        }
      }
      .padding(.horizontal, 16)
      .padding(.top, 12)
      .padding(.bottom, 24)
    }
    .background(Palette.app)
    .safeAreaInset(edge: .bottom, spacing: 0) {
      if isRemoved {
        removedFooter
      } else {
        dmComposer
      }
    }
    .panelPage(Text(verbatim: "@\(member.name)"), subtitle: navSubtitle, gradient: false)
    .failureAlert($sendError)
  }

  private func briefCard(seq: Int?, text: String) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 6) {
        Image(icon: .share).font(Typography.icon(14)).foregroundStyle(Palette.control)
        Text("Brief from @coordinator")
          .font(Typography.scaled(13.5, .semibold, relativeTo: .footnote))
          .foregroundStyle(Palette.ink)
        Spacer(minLength: 8)
        if let seq {
          Text(verbatim: "#\(seq)")
            .font(Typography.mono(12, relativeTo: .caption))
            .foregroundStyle(Palette.faint)
        }
      }
      Text(verbatim: text)
        .font(Typography.scaled(14.5, relativeTo: .subheadline))
        .foregroundStyle(Palette.ink2)
        .lineSpacing(3)
    }
    .padding(14)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Palette.line, lineWidth: 0.5))
  }

  private var dmComposer: some View {
    VStack(spacing: 8) {
      // Direct message banner (`dmbar`)
      VStack(alignment: .leading, spacing: 6) {
        HStack(spacing: 8) {
          Pill(Text("Direct message · @\(member.name)"), tone: .blue)
          Spacer(minLength: 4)
          Button("Request model switch") {
            onRequestModelSwitch()
          }
          .buttonStyle(.secondary(.small))
        }
        HStack(spacing: 5) {
          Image(icon: .eyeOff).font(Typography.icon(13))
          Text("Only this member sees it, not the shared board")
        }
        .font(Typography.scaled(12, relativeTo: .caption))
        .foregroundStyle(Palette.ink3)
      }
      .padding(12)
      .kettuGlass(in: RoundedRectangle(cornerRadius: 18, style: .continuous), fallback: .surface)
      .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Palette.lineSubtle, lineWidth: 0.5))
      .padding(.horizontal, 12)

      // Lightweight composer with fixed model chip
      VStack(spacing: 8) {
        TextField("Direct message @\(member.name)…", text: $draft, axis: .vertical)
          .font(Typography.body)
          .lineLimit(1...5)
          .padding(.horizontal, 4)

        HStack(spacing: 8) {
          if let model = member.model, !model.isEmpty {
            HStack(spacing: 5) {
              Image(icon: .chip).font(Typography.icon(13)).foregroundStyle(Palette.ink3)
              Text(verbatim: model)
                .font(Typography.scaled(13, .medium, relativeTo: .footnote))
                .foregroundStyle(Palette.ink2)
                .lineLimit(1)
            }
            .padding(.horizontal, 10)
            .frame(height: 30)
            .background(Palette.subtle, in: Capsule())
          }
          Spacer(minLength: 0)
          Button {
            Task { await sendDirectMessage() }
          } label: {
            Group {
              if sending {
                ProgressView().controlSize(.small)
              } else {
                Image(icon: .arrowUp).font(Typography.icon(17))
              }
            }
            .foregroundStyle(canSend ? Palette.onFill : Palette.faint)
            .frame(width: 34, height: 34)
            .background(canSend ? Palette.inkFill : Palette.subtle, in: Circle())
          }
          .buttonStyle(.plain)
          .disabled(!canSend)
          .accessibilityLabel("Send direct message")
        }
      }
      .padding(12)
      .background(Palette.composerCard, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
      .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(Palette.line, lineWidth: 0.5))
      .padding(.horizontal, 12)
      .padding(.bottom, 8)
    }
    .padding(.top, 8)
    .background(Palette.tray.ignoresSafeArea(edges: .bottom))
  }

  private var removedFooter: some View {
    VStack(spacing: 12) {
      HStack(alignment: .top, spacing: 10) {
        Image(icon: .unavailable).font(Typography.icon(18)).foregroundStyle(Palette.ink3)
        Text("@\(member.name) was permanently removed by the Coordinator and its workspace was cleaned up.")
          .font(Typography.scaled(13.5, relativeTo: .footnote))
          .foregroundStyle(Palette.ink2)
          .fixedSize(horizontal: false, vertical: true)
      }
      .frame(maxWidth: .infinity, alignment: .leading)

      Button {
        onBackToCoordinator()
      } label: {
        HStack(spacing: 6) {
          Image(icon: .arrowLeft).font(Typography.icon(15))
          Text("Back to Coordinator")
        }
        .frame(maxWidth: .infinity)
      }
      .buttonStyle(KettuButtonStyle(kind: .secondary, size: .large, fill: true, pill: true))
    }
    .padding(16)
    .background(Palette.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Palette.line, lineWidth: 0.5))
    .padding(.horizontal, 12)
    .padding(.bottom, 8)
  }

  private var canSend: Bool {
    !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !sending && host.state.isConnected
  }

  private func sendDirectMessage() async {
    let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { return }
    guard let targetId = member.sessionId, !targetId.isEmpty else {
      sendError = String(localized: "@\(member.name) doesn’t have an active direct session yet.")
      return
    }
    sending = true
    defer { sending = false }
    do {
      try await host.client.sendSwarmDirectMessage(to: targetId, text: text)
      sentDirectMessages.append(SentDM(text: text))
      draft = ""
    } catch {
      sendError = host.words(for: error) ?? error.localizedDescription
    }
  }
}
