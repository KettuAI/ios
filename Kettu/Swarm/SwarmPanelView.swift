import KettuKit
import SwiftUI

/// Full Swarm panel pushed from Workbench `Swarm` tile or `SwarmLiveDock` (`g6-live/swarm*.html`):
/// Header (`Live`, active/standby counts), Goal & progress card, and segmented `Board` / `Members` / `Graph`.
struct SwarmPanelView: View {
  enum Tab: Hashable, CaseIterable {
    case board, members, graph
  }

  let session: SessionModel
  /// Optional hook when caller wants to push a member's full `SessionScreen` externally.
  var onOpenMemberSession: ((String) -> Void)?
  /// Optional hook when caller wants to prefill the Coordinator composer externally.
  var onPrefillCoordinator: ((String) -> Void)?

  @State private var swarm: SwarmSessionModel
  @State private var tab: Tab = .board
  @State private var boardQuery = ""
  @State private var followLive = true
  @State private var selectedChannel: String?
  @State private var filterMember: String?
  @State private var highlightedSeq: Int?
  @State private var memberQuery = ""
  @State private var showRemovedMembers = false
  @State private var openedMember: SwarmMember?
  @State private var toast: MarketToast?
  @Environment(\.dismiss) private var dismiss

  init(
    session: SessionModel,
    onOpenMemberSession: ((String) -> Void)? = nil,
    onPrefillCoordinator: ((String) -> Void)? = nil
  ) {
    self.session = session
    self.onOpenMemberSession = onOpenMemberSession
    self.onPrefillCoordinator = onPrefillCoordinator
    _swarm = State(initialValue: SwarmSessionModel.of(session))
  }

  private var host: HostModel { session.host }

  var body: some View {
    Group {
      if let snapshot = swarm.snapshot {
        swarmContent(snapshot)
      } else if !swarm.loaded {
        ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
      } else {
        PanelEmpty(
          icon: .share,
          title: Text("No Swarm in this session"),
          detail: Text("Start a Swarm with /swarm to watch its shared board, members, and collaboration graph here.")
        ) {
          Button("Reload") { Task { await swarm.reload() } }
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(tab == .members ? Palette.desk : Palette.app)
    .overlay(alignment: .bottom) {
      if let toast {
        MarketToastView(toast: toast) { self.toast = nil }
          .padding(.bottom, 24)
          .transition(.move(edge: .bottom).combined(with: .opacity))
          .task(id: toast.id) {
            try? await Task.sleep(for: .seconds(2.5))
            self.toast = nil
          }
      }
    }
    .animation(.easeOut(duration: 0.2), value: toast)
    .panelPage(
      Text("Swarm"),
      subtitle: session.session?.title ?? session.summary?.title,
      gradient: false
    )
    .navigationDestination(item: $openedMember) { member in
      if let snapshot = swarm.snapshot {
        SwarmMemberDMView(
          session: session,
          snapshot: snapshot,
          member: member,
          onRequestModelSwitch: { prefillCoordinator(SwarmCoordinatorPrompts.switchModel(for: member.name)) },
          onBackToCoordinator: { openedMember = nil }
        )
      }
    }
    .task { await swarm.follow() }
    .onDisappear { swarm.markAllRead() }
  }

  // MARK: Header + Overview + Segmented

  private func swarmContent(_ snapshot: SwarmSnapshot) -> some View {
    VStack(spacing: 0) {
      swarmHeader(snapshot)
      overviewCard(snapshot)
      Segmented(selection: $tab, options: Tab.allCases, small: true) { item in
        switch item {
        case .board:
          Text("Board \(Text(verbatim: "\(snapshot.posts.count)").foregroundStyle(Palette.faint))")
        case .members:
          Text("Members \(Text(verbatim: "\(snapshot.liveMembers.count)").foregroundStyle(Palette.faint))")
        case .graph:
          Text("Graph")
        }
      }
      .padding(.horizontal, 16)
      .padding(.top, 10)
      .padding(.bottom, 6)

      switch tab {
      case .board:
        boardTab(snapshot)
      case .members:
        membersTab(snapshot)
      case .graph:
        SwarmGraphTab(snapshot: snapshot)
      }
    }
  }

  private func swarmHeader(_ snapshot: SwarmSnapshot) -> some View {
    let active = snapshot.activeMembers.count
    let standby = snapshot.standbyMembers.count
    return HStack(spacing: 8) {
      Image(icon: .share).font(Typography.icon(19)).foregroundStyle(Palette.control)
      Text(verbatim: snapshot.title)
        .font(Typography.scaled(17, .semibold, relativeTo: .headline))
        .foregroundStyle(Palette.ink)
        .lineLimit(1)
      switch snapshot.status {
      case .active: LiveStatusPill(blue: true, label: "Live")
      case .done: Pill("Done", tone: .ok)
      case .idle: Pill("Idle", tone: .neutral)
      }
      Spacer(minLength: 4)
      Text("\(active) active · \(standby) standby")
        .font(Typography.scaled(12.5, relativeTo: .caption).monospacedDigit())
        .foregroundStyle(Palette.ink3)
        .lineLimit(1)
    }
    .padding(.horizontal, 16)
    .padding(.top, 8)
    .padding(.bottom, 8)
  }

  private func overviewCard(_ snapshot: SwarmSnapshot) -> some View {
    let overview = snapshot.overview
    return VStack(alignment: .leading, spacing: 9) {
      HStack(alignment: .firstTextBaseline, spacing: 8) {
        Text(verbatim: overview.goal ?? snapshot.title)
          .font(Typography.scaled(14.5, .medium, relativeTo: .subheadline))
          .foregroundStyle(Palette.ink)
          .lineLimit(2)
        Spacer(minLength: 8)
        Text("\(overview.doneCount) / \(overview.totalCount) done")
          .font(Typography.scaled(13, .semibold, relativeTo: .footnote).monospacedDigit())
          .foregroundStyle(Palette.ink)
          .fixedSize()
      }

      GeometryReader { geo in
        ZStack(alignment: .leading) {
          Capsule().fill(Palette.ringTrack)
          Capsule().fill(Palette.control)
            .frame(width: max(0, geo.size.width * overview.progress))
        }
      }
      .frame(height: 5)

      if !overview.streams.isEmpty {
        MarketFlow(spacing: 6) {
          ForEach(overview.streams) { stream in
            HStack(spacing: 5) {
              Circle()
                .fill(streamColor(stream.status))
                .frame(width: 6, height: 6)
              Text(verbatim: stream.title)
                .font(Typography.scaled(12.5, relativeTo: .caption))
                .foregroundStyle(Palette.ink2)
                .lineLimit(1)
            }
            .padding(.horizontal, 9)
            .frame(height: 26)
            .background(Palette.card, in: Capsule())
            .overlay(Capsule().strokeBorder(Palette.lineSubtle, lineWidth: 0.5))
          }
        }
      }
    }
    .padding(12)
    .background(Palette.subtle, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    .padding(.horizontal, 16)
  }

  private func streamColor(_ status: SwarmWorkstream.Status) -> Color {
    switch status {
    case .done: Palette.online
    case .active: Palette.control
    case .pending: Palette.faint
    }
  }

  // MARK: Board tab (`swarm.html`)

  private func boardTab(_ snapshot: SwarmSnapshot) -> some View {
    let filtered = filteredPosts(snapshot.posts)
    let latestSeq = snapshot.latestPost?.seq
    let firstUnreadIndex = filtered.firstIndex { $0.seq > swarm.seenPostSeq }

    return VStack(spacing: 0) {
      HStack(spacing: 10) {
        HStack(spacing: 6) {
          Image(icon: .search).font(Typography.icon(15)).foregroundStyle(Palette.ink3)
          TextField("Search posts, @member or #seq…", text: $boardQuery)
            .font(Typography.scaled(14.5, relativeTo: .subheadline))
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
          if !boardQuery.isEmpty {
            Button {
              boardQuery = ""
            } label: {
              Image(icon: .xCircle).font(Typography.icon(14)).foregroundStyle(Palette.faint)
            }
            .buttonStyle(.plain)
          }
        }
        .padding(.horizontal, 10)
        .frame(height: 36)
        .background(Palette.subtle, in: RoundedRectangle(cornerRadius: 11, style: .continuous))

        HStack(spacing: 6) {
          Text("Follow")
            .font(Typography.scaled(13.5, relativeTo: .footnote))
            .foregroundStyle(Palette.ink2)
          Toggle("Follow", isOn: $followLive)
            .labelsHidden()
            .toggleStyle(SoftToggleStyle())
        }
      }
      .padding(.horizontal, 16)
      .padding(.vertical, 6)

      if snapshot.showsChannels || filterMember != nil {
        ScrollView(.horizontal) {
          HStack(spacing: 6) {
            if let member = filterMember {
              Button {
                filterMember = nil
              } label: {
                HStack(spacing: 4) {
                  Text(verbatim: "@\(member)")
                  Image(icon: .close).font(Typography.icon(11))
                }
                .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
                .foregroundStyle(Palette.primaryInk)
                .padding(.horizontal, 10)
                .frame(height: 26)
                .background(Palette.primaryBg, in: Capsule())
              }
              .buttonStyle(.plain)
            }
            if snapshot.showsChannels {
              channelChip(nil, title: String(localized: "All channels"))
              ForEach(snapshot.channels, id: \.self) { ch in
                channelChip(ch, title: "#\(ch)")
              }
            }
          }
          .padding(.horizontal, 16)
        }
        .scrollIndicators(.hidden)
        .padding(.bottom, 6)
      }

      ScrollViewReader { proxy in
        ScrollView {
          LazyVStack(spacing: 10) {
            if filtered.isEmpty {
              PanelEmpty(
                icon: .message,
                title: Text("No matching posts"),
                detail: Text("Clear the filter to see all posts on the shared board.")
              )
            } else {
              ForEach(Array(filtered.enumerated()), id: \.element.seq) { idx, post in
                if firstUnreadIndex == idx && idx > 0 {
                  newMessagesDivider
                }
                SwarmPostCard(
                  post: post,
                  showChannel: snapshot.showsChannels,
                  isLatest: post.seq == latestSeq,
                  isHighlighted: post.seq == highlightedSeq,
                  onTapMention: { target in
                    if target != "all" && !target.hasPrefix("#") {
                      withAnimation(.snappy(duration: 0.18)) {
                        filterMember = (filterMember == target) ? nil : target
                      }
                    }
                  },
                  onTapRef: { seq in
                    highlightedSeq = seq
                    withAnimation(.snappy(duration: 0.25)) {
                      proxy.scrollTo(seq, anchor: .center)
                    }
                    Task {
                      try? await Task.sleep(for: .seconds(1.5))
                      if highlightedSeq == seq { highlightedSeq = nil }
                    }
                  }
                )
                .id(post.seq)
              }
            }
          }
          .padding(.horizontal, 16)
          .padding(.top, 6)
          .padding(.bottom, 24)
        }
        .refreshable { await swarm.reload() }
        .onChange(of: snapshot.latestPost?.seq) { _, seq in
          if followLive, let seq {
            withAnimation(.easeOut(duration: 0.2)) {
              proxy.scrollTo(seq, anchor: .bottom)
            }
          }
        }
      }
    }
  }

  private func channelChip(_ channel: String?, title: String) -> some View {
    let active = selectedChannel == channel
    return Button {
      selectedChannel = channel
    } label: {
      Text(verbatim: title)
        .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
        .foregroundStyle(active ? Palette.onFill : Palette.ink2)
        .padding(.horizontal, 10)
        .frame(height: 26)
        .background(active ? Palette.inkFill : Palette.subtle, in: Capsule())
    }
    .buttonStyle(.plain)
  }

  private var newMessagesDivider: some View {
    HStack(spacing: 10) {
      Rectangle().fill(Palette.control.opacity(0.35)).frame(height: 1)
      Text("New messages")
        .font(Typography.scaled(12, .semibold, relativeTo: .caption))
        .foregroundStyle(Palette.primaryInk)
        .fixedSize()
      Rectangle().fill(Palette.control.opacity(0.35)).frame(height: 1)
    }
    .padding(.vertical, 4)
  }

  private func filteredPosts(_ posts: [SwarmPost]) -> [SwarmPost] {
    let needle = boardQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    return posts.filter { post in
      if let selectedChannel, post.channel != selectedChannel { return false }
      if let filterMember, post.agent.lowercased() != filterMember.lowercased(),
        !post.mentions.contains(filterMember.lowercased())
      {
        return false
      }
      guard !needle.isEmpty else { return true }
      if needle.hasPrefix("#"), let seq = Int(needle.dropFirst()) {
        return post.seq == seq || post.refs.contains(seq)
      }
      if needle.hasPrefix("@") {
        let m = String(needle.dropFirst())
        return post.agent.lowercased().contains(m) || post.mentions.contains { $0.contains(m) }
      }
      return post.text.lowercased().contains(needle) || post.agent.lowercased().contains(needle)
    }
  }

  // MARK: Members tab (`swarm-members.html` & `swarm-member.html`)

  private func membersTab(_ snapshot: SwarmSnapshot) -> some View {
    let filtered = filteredMembers(snapshot.members)
    let coordinators = filtered.filter { $0.role == .coordinator && $0.state != .killed }
    let working = filtered.filter { $0.role != .coordinator && $0.state == .working }
    let standby = filtered.filter { $0.role != .coordinator && ($0.state == .waiting || $0.state == .stopped) }
    let removed = filtered.filter { $0.state == .killed }

    return ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 6) {
          Image(icon: .search).font(Typography.icon(15)).foregroundStyle(Palette.ink3)
          TextField("Search members, roles or models…", text: $memberQuery)
            .font(Typography.scaled(14.5, relativeTo: .subheadline))
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
          if !memberQuery.isEmpty {
            Button {
              memberQuery = ""
            } label: {
              Image(icon: .xCircle).font(Typography.icon(14)).foregroundStyle(Palette.faint)
            }
            .buttonStyle(.plain)
          }
        }
        .padding(.horizontal, 12)
        .frame(height: 38)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Palette.line, lineWidth: 0.5))
        .padding(.horizontal, 16)
        .padding(.top, 6)
        .padding(.bottom, 8)

        if !coordinators.isEmpty {
          memberSectionHeader(Text("Coordinator (\(coordinators.count))"))
          memberGroup(coordinators)
        }
        if !working.isEmpty {
          memberSectionHeader(Text("Working (\(working.count))"))
          memberGroup(working)
        }
        if !standby.isEmpty {
          memberSectionHeader(Text("Standby · idle at zero cost (\(standby.count))"))
          memberGroup(standby)
        }
        if !removed.isEmpty {
          Button {
            withAnimation(.snappy(duration: 0.2)) { showRemovedMembers.toggle() }
          } label: {
            HStack {
              Text("Removed (\(removed.count))")
              Spacer()
              Image(icon: showRemovedMembers ? .chevronDown : .chevronRight).font(Typography.icon(13))
            }
            .font(Typography.section)
            .foregroundStyle(Palette.ink3)
            .padding(.horizontal, 20)
            .padding(.top, 16)
            .padding(.bottom, 6)
          }
          .buttonStyle(.plain)
          if showRemovedMembers {
            memberGroup(removed)
          }
        }

        Text("Switch model and Remove go to @coordinator as a message you check before sending.")
          .font(Typography.scaled(12.5, relativeTo: .footnote))
          .foregroundStyle(Palette.ink3)
          .padding(.horizontal, 22)
          .padding(.top, 14)
          .padding(.bottom, 28)
      }
    }
    .refreshable { await swarm.reload() }
  }

  private func memberSectionHeader(_ title: Text) -> some View {
    title
      .font(Typography.section)
      .foregroundStyle(Palette.ink3)
      .padding(.horizontal, 20)
      .padding(.top, 14)
      .padding(.bottom, 6)
  }

  private func memberGroup(_ members: [SwarmMember]) -> some View {
    VStack(spacing: 0) {
      ForEach(Array(members.enumerated()), id: \.element.id) { idx, member in
        if idx > 0 {
          Rectangle().fill(Palette.lineSubtle).frame(height: 0.5).padding(.leading, 38)
        }
        memberRow(member)
      }
    }
    .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Palette.line, lineWidth: 0.5))
    .padding(.horizontal, 16)
  }

  private func memberRow(_ member: SwarmMember) -> some View {
    Button {
      openMember(member)
    } label: {
      HStack(alignment: .top, spacing: 10) {
        memberDot(member)
          .padding(.top, 6)
        VStack(alignment: .leading, spacing: 3) {
          HStack(spacing: 6) {
            Text(verbatim: "@\(member.name)")
              .font(Typography.mono(14.5, relativeTo: .body, weight: .semibold))
              .foregroundStyle(member.state == .killed ? Palette.ink3 : Palette.ink)
            KindTag(Text(verbatim: member.role.displayTitle))
            if member.quotaPaused == true {
              Pill("Quota paused", tone: .warn)
            }
          }
          Text(verbatim: memberMetaLine(member))
            .font(Typography.scaled(12.5, relativeTo: .footnote))
            .foregroundStyle(Palette.ink3)
            .lineLimit(1)
          if let summary = member.summary, !summary.isEmpty {
            Text(verbatim: summary)
              .font(Typography.scaled(13.5, relativeTo: .subheadline))
              .foregroundStyle(Palette.ink2)
              .lineLimit(2)
          }
        }
        Spacer(minLength: 6)
        Image(icon: .chevronRight)
          .font(Typography.icon(14))
          .foregroundStyle(Palette.faint)
          .padding(.top, 4)
      }
      .padding(.horizontal, 14)
      .padding(.vertical, 12)
      .opacity(member.state == .killed ? 0.65 : 1)
      .contentShape(Rectangle())
    }
    .buttonStyle(PanelRowStyle())
    .contextMenu {
      Button {
        openMember(member)
      } label: {
        Label("Open session", image: .arrowRight)
      }
      if member.role != .coordinator && member.state != .killed {
        Button {
          prefillCoordinator(SwarmCoordinatorPrompts.switchModel(for: member.name))
        } label: {
          Label("Switch model…", image: .swap)
        }
        Button(role: .destructive) {
          prefillCoordinator(SwarmCoordinatorPrompts.remove(memberName: member.name))
        } label: {
          Label("Remove", image: .trash)
        }
      }
    }
  }

  private func memberDot(_ member: SwarmMember) -> some View {
    let color: Color =
      switch member.state {
      case .working: Palette.control
      case .waiting: Palette.online
      case .stopped, .killed: Palette.faint
      }
    return Circle()
      .fill(color)
      .frame(width: 8, height: 8)
      .shadow(color: member.state == .working ? Palette.control.opacity(0.45) : .clear, radius: 4)
  }

  private func memberMetaLine(_ member: SwarmMember) -> String {
    var parts: [String] = []
    if let model = member.model, !model.isEmpty { parts.append(model) }
    parts.append(member.workspaceMode.displayTitle)
    if member.lastPostSeq > 0 { parts.append(String(localized: "Latest #\(member.lastPostSeq)")) }
    return parts.joined(separator: " \u{00B7} ")
  }

  private func filteredMembers(_ members: [SwarmMember]) -> [SwarmMember] {
    let needle = memberQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    guard !needle.isEmpty else { return members }
    return members.filter { m in
      m.name.lowercased().contains(needle)
        || m.role.displayTitle.lowercased().contains(needle)
        || (m.model?.lowercased().contains(needle) ?? false)
        || (m.summary?.lowercased().contains(needle) ?? false)
    }
  }

  private func openMember(_ member: SwarmMember) {
    if member.role == .coordinator {
      if let coordId = swarm.coordinatorSessionId, coordId != session.id, let onOpenMemberSession {
        onOpenMemberSession(coordId)
      } else {
        dismiss()
      }
      return
    }
    openedMember = member
  }

  private func prefillCoordinator(_ prompt: String) {
    if let onPrefillCoordinator {
      onPrefillCoordinator(prompt)
      dismiss()
      return
    }
    let targetSession: SessionModel
    if let coordId = swarm.coordinatorSessionId {
      targetSession = host.session(coordId)
    } else {
      targetSession = session
    }
    targetSession.draft = prompt
    targetSession.focusComposer = true
    toast = MarketToast(text: String(localized: "Drafted message for @coordinator"), ok: true)
    dismiss()
  }
}

// MARK: - Swarm Post Card

struct SwarmPostCard: View {
  let post: SwarmPost
  let showChannel: Bool
  var isLatest = false
  var isHighlighted = false
  var onTapMention: ((String) -> Void)?
  var onTapRef: ((Int) -> Void)?

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 6) {
        Text(verbatim: "#\(post.seq)")
          .font(Typography.mono(12.5, relativeTo: .caption, weight: .medium))
          .foregroundStyle(Palette.ink3)
        Text(verbatim: "@\(post.agent)")
          .font(Typography.mono(13.5, relativeTo: .subheadline, weight: .semibold))
          .foregroundStyle(Palette.ink)
        if showChannel && !post.channel.isEmpty {
          Text(verbatim: "#\(post.channel)")
            .font(Typography.mono(12, relativeTo: .caption))
            .foregroundStyle(Palette.ink3)
        }
        switch post.kind {
        case .done: Pill("Done", tone: .ok)
        case .stall: Pill("Stall", tone: .warn)
        case .brief: Pill("Brief", tone: .blue)
        case .normal: EmptyView()
        }
        Spacer(minLength: 4)
        Text(verbatim: formattedTime(post.time))
          .font(Typography.scaled(12, relativeTo: .caption))
          .foregroundStyle(Palette.ink3)
      }

      SwarmTokenizedBody(text: post.text, onTapMention: onTapMention, onTapRef: onTapRef)
    }
    .padding(13)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Palette.card, in: shape)
    .overlay(
      shape.strokeBorder(
        (isLatest || isHighlighted) ? Palette.control : Palette.line,
        lineWidth: (isLatest || isHighlighted) ? 1.5 : 0.5
      )
    )
    .shadow(color: isLatest ? Palette.control.opacity(0.10) : .clear, radius: 8, y: 2)
  }

  private func formattedTime(_ raw: String) -> String {
    guard !raw.isEmpty else { return "" }
    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let date = iso.date(from: raw) ?? ISO8601DateFormatter().date(from: raw) {
      if abs(date.timeIntervalSinceNow) < 45 { return String(localized: "Now") }
      return date.formatted(date: .omitted, time: .shortened)
    }
    return raw
  }
}

/// Renders a Swarm post's body with interactive `@member` blue pills, `#seq` monospace reference
/// pills, and inline code styling.
private struct SwarmTokenizedBody: View {
  let text: String
  var onTapMention: ((String) -> Void)?
  var onTapRef: ((Int) -> Void)?

  var body: some View {
    let tokens = SwarmPostToken.tokenize(text)
    VStack(alignment: .leading, spacing: 6) {
      Text(attributed(tokens))
        .font(Typography.scaled(14.5, relativeTo: .subheadline))
        .foregroundStyle(Palette.ink)
        .lineSpacing(3)
        .frame(maxWidth: .infinity, alignment: .leading)
        .environment(
          \.openURL,
          OpenURLAction { url in
            if url.scheme == "kettu-swarm" {
              if url.host == "mention", let name = url.pathComponents.dropFirst().first {
                onTapMention?(name)
                return .handled
              }
              if url.host == "ref", let raw = url.pathComponents.dropFirst().first, let seq = Int(raw) {
                onTapRef?(seq)
                return .handled
              }
            }
            return .systemAction
          }
        )
    }
  }

  private func attributed(_ tokens: [SwarmPostToken]) -> AttributedString {
    var out = AttributedString()
    for token in tokens {
      switch token {
      case .text(let s):
        out += AttributedString(s)
      case .mention(let name):
        var piece = AttributedString("@\(name)")
        piece.font = Typography.mono(13.5, relativeTo: .subheadline, weight: .medium)
        piece.foregroundColor = Palette.primaryInk
        piece.backgroundColor = Palette.primaryBg
        if let url = URL(string: "kettu-swarm://mention/\(name)") {
          piece.link = url
        }
        out += piece
      case .ref(let seq):
        var piece = AttributedString("#\(seq)")
        piece.font = Typography.mono(13, relativeTo: .subheadline, weight: .semibold)
        piece.foregroundColor = Palette.ink
        piece.backgroundColor = Palette.subtle
        if let url = URL(string: "kettu-swarm://ref/\(seq)") {
          piece.link = url
        }
        out += piece
      case .code(let code):
        var piece = AttributedString(code)
        piece.font = Typography.mono(13, relativeTo: .subheadline)
        piece.foregroundColor = Palette.codeInline
        piece.backgroundColor = Palette.codeInlineBg
        out += piece
      }
    }
    return out
  }
}

// MARK: - Directed `@mention` Collaboration Graph (`swarm-graph.html`)

struct SwarmGraphTab: View {
  let snapshot: SwarmSnapshot
  @State private var selectedNode: String?
  @State private var stepIndex: Int?
  @State private var playing = false
  @State private var playTask: Task<Void, Never>?

  private var posts: [SwarmPost] { snapshot.posts.sorted { $0.seq < $1.seq } }
  private var totalSteps: Int { posts.count }
  private var effectiveStep: Int {
    if let stepIndex, totalSteps > 0 { return min(max(1, stepIndex), totalSteps) }
    return totalSteps
  }
  private var isLive: Bool { stepIndex == nil || effectiveStep == totalSteps }
  private var activePost: SwarmPost? {
    guard totalSteps > 0, effectiveStep >= 1, effectiveStep <= totalSteps else { return nil }
    return posts[effectiveStep - 1]
  }

  var body: some View {
    let upToSeq = activePost?.seq
    let edges = SwarmGraphEdge.build(members: snapshot.members, posts: posts, upToSeq: upToSeq)

    ScrollView {
      VStack(spacing: 12) {
        if totalSteps > 0 {
          playbackBar
        }
        graphCanvas(members: snapshot.members, edges: edges)
        if let post = activePost {
          SwarmPostCard(post: post, showChannel: snapshot.showsChannels, isLatest: false)
            .padding(.horizontal, 16)
        }
      }
      .padding(.top, 4)
      .padding(.bottom, 24)
    }
    .onDisappear { stopPlayback() }
  }

  private var playbackBar: some View {
    HStack(spacing: 10) {
      Button {
        togglePlayback()
      } label: {
        Image(icon: playing ? .pause : .play)
          .font(Typography.icon(15))
          .foregroundStyle(Palette.ink)
          .frame(width: 32, height: 32)
          .background(Palette.card, in: Circle())
          .overlay(Circle().strokeBorder(Palette.line, lineWidth: 0.5))
      }
      .buttonStyle(.plain)
      .accessibilityLabel(playing ? "Pause replay" : "Play replay")

      Slider(
        value: Binding(
          get: { Double(effectiveStep) },
          set: { next in
            stopPlayback()
            let rounded = Int(next.rounded())
            stepIndex = rounded >= totalSteps ? nil : max(1, rounded)
          }
        ),
        in: 1...Double(max(1, totalSteps)),
        step: 1
      )
      .tint(Palette.control)
      .disabled(totalSteps <= 1)

      Text(verbatim: "#\(effectiveStep)/\(totalSteps)")
        .font(Typography.mono(12.5, relativeTo: .caption, weight: .medium))
        .foregroundStyle(Palette.ink2)
        .fixedSize()

      Button {
        stopPlayback()
        stepIndex = nil
      } label: {
        Text("Live")
          .font(Typography.scaled(12.5, .semibold, relativeTo: .caption))
          .foregroundStyle(isLive ? Palette.primaryInk : Palette.ink2)
          .padding(.horizontal, 10)
          .frame(height: 28)
          .background(isLive ? Palette.primaryBg : Palette.card, in: Capsule())
      }
      .buttonStyle(.plain)
    }
    .padding(.horizontal, 12)
    .padding(.vertical, 8)
    .background(Palette.subtle, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    .padding(.horizontal, 16)
  }

  private func graphCanvas(members: [SwarmMember], edges: [SwarmGraphEdge]) -> some View {
    let positions = nodePositions(for: members)
    let connectedToSelected: Set<String> = {
      guard let selectedNode else { return [] }
      var set: Set<String> = [selectedNode]
      for edge in edges where edge.from == selectedNode || edge.to == selectedNode {
        set.insert(edge.from)
        set.insert(edge.to)
      }
      return set
    }()

    return VStack(spacing: 0) {
      GeometryReader { geo in
        let size = geo.size
        ZStack {
          graphEdgesCanvas(edges: edges, positions: positions)
          graphEdgeBadges(edges: edges, positions: positions, size: size)
          graphMemberNodes(
            members: members,
            positions: positions,
            connectedToSelected: connectedToSelected,
            size: size
          )
        }
      }
      .frame(height: 310)

      Text("Tap a node to focus its links")
        .font(Typography.scaled(12, relativeTo: .caption))
        .foregroundStyle(Palette.ink3)
        .padding(.bottom, 12)
    }
    .background(Palette.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Palette.line, lineWidth: 0.5))
    .padding(.horizontal, 16)
  }

  private func graphEdgesCanvas(edges: [SwarmGraphEdge], positions: [String: CGPoint]) -> some View {
    Canvas { ctx, canvasSize in
      for edge in edges {
        guard let p1 = positions[edge.from], let p2 = positions[edge.to] else { continue }
        let start = CGPoint(x: p1.x * canvasSize.width, y: p1.y * canvasSize.height)
        let end = CGPoint(x: p2.x * canvasSize.width, y: p2.y * canvasSize.height)
        let mid = curveControlPoint(start: start, end: end)
        var path = Path()
        path.move(to: start)
        path.addQuadCurve(to: end, control: mid)

        let focused = selectedNode != nil && (edge.from == selectedNode || edge.to == selectedNode)
        let dimmed = selectedNode != nil && !focused
        let strokeColor: Color = focused ? Palette.control : Palette.lineStrong.opacity(dimmed ? 0.35 : 0.85)
        let width: CGFloat = focused ? min(4, 1.5 + CGFloat(edge.count) * 0.7) : 1.5
        ctx.stroke(path, with: .color(strokeColor), style: StrokeStyle(lineWidth: width, lineCap: .round))
      }
    }
  }

  private func graphEdgeBadges(
    edges: [SwarmGraphEdge], positions: [String: CGPoint], size: CGSize
  ) -> some View {
    ForEach(edges) { edge in
      if let p1 = positions[edge.from], let p2 = positions[edge.to] {
        graphEdgeBadge(edge: edge, p1: p1, p2: p2, size: size)
      }
    }
  }

  private func graphEdgeBadge(
    edge: SwarmGraphEdge, p1: CGPoint, p2: CGPoint, size: CGSize
  ) -> some View {
    let start = CGPoint(x: p1.x * size.width, y: p1.y * size.height)
    let end = CGPoint(x: p2.x * size.width, y: p2.y * size.height)
    let ctrl = curveControlPoint(start: start, end: end)
    let badgePoint = CGPoint(
      x: 0.25 * start.x + 0.5 * ctrl.x + 0.25 * end.x,
      y: 0.25 * start.y + 0.5 * ctrl.y + 0.25 * end.y
    )
    let focused = selectedNode != nil && (edge.from == selectedNode || edge.to == selectedNode)
    let dimmed = selectedNode != nil && !focused
    return Circle()
      .fill(Palette.card)
      .frame(width: 22, height: 22)
      .overlay(
        Circle().strokeBorder(focused ? Palette.control : Palette.lineStrong, lineWidth: focused ? 1.5 : 1)
      )
      .overlay {
        Text(verbatim: "\(edge.count)")
          .font(Typography.mono(10.5, relativeTo: .caption2, weight: .semibold))
          .foregroundStyle(focused ? Palette.primaryInk : Palette.ink2)
      }
      .opacity(dimmed ? 0.4 : 1)
      .position(badgePoint)
  }

  private func graphMemberNodes(
    members: [SwarmMember], positions: [String: CGPoint], connectedToSelected: Set<String>, size: CGSize
  ) -> some View {
    ForEach(members) { member in
      if let rel = positions[member.name] {
        graphMemberNode(
          member: member,
          isSelected: selectedNode == member.name,
          isDimmed: selectedNode != nil && !connectedToSelected.contains(member.name),
          point: CGPoint(x: rel.x * size.width, y: rel.y * size.height)
        )
      }
    }
  }

  private func graphMemberNode(
    member: SwarmMember, isSelected: Bool, isDimmed: Bool, point: CGPoint
  ) -> some View {
    let dotColor: Color =
      switch member.state {
      case .working: Palette.control
      case .killed: Palette.faint
      case .waiting, .stopped: Palette.online
      }
    let sub: String =
      if member.role == .coordinator {
        member.role.displayTitle
      } else if member.workspaceMode == .branch {
        "\(member.role.displayTitle) \u{00B7} \(member.workspaceMode.shortLabel)"
      } else {
        member.role.displayTitle
      }
    return Button {
      withAnimation(.snappy(duration: 0.2)) {
        selectedNode = (selectedNode == member.name) ? nil : member.name
      }
    } label: {
      VStack(spacing: 1) {
        HStack(spacing: 5) {
          Circle().fill(dotColor).frame(width: 6, height: 6)
          Text(verbatim: "@\(member.name)")
            .font(Typography.mono(12.5, relativeTo: .caption, weight: .semibold))
            .foregroundStyle(Palette.ink)
            .lineLimit(1)
        }
        Text(verbatim: sub)
          .font(Typography.scaled(11, relativeTo: .caption2))
          .foregroundStyle(Palette.ink3)
          .lineLimit(1)
      }
      .padding(.horizontal, 10)
      .padding(.vertical, 7)
      .background(Palette.card, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
      .overlay(
        RoundedRectangle(cornerRadius: 12, style: .continuous)
          .strokeBorder(isSelected ? Palette.control : Palette.line, lineWidth: isSelected ? 2 : 0.5)
      )
      .shadow(color: isSelected ? Palette.control.opacity(0.22) : .black.opacity(0.05), radius: 8, y: 2)
      .opacity(isDimmed ? 0.36 : 1)
    }
    .buttonStyle(.plain)
    .position(point)
  }

  private func curveControlPoint(start: CGPoint, end: CGPoint) -> CGPoint {
    CGPoint(
      x: (start.x + end.x) / 2 + (end.y - start.y) * 0.08,
      y: (start.y + end.y) / 2 - (end.x - start.x) * 0.08
    )
  }

  /// Deterministic tiered/radial layout with Coordinator at top center and other members below.
  private func nodePositions(for members: [SwarmMember]) -> [String: CGPoint] {
    var out: [String: CGPoint] = [:]
    let coordinators = members.filter { $0.role == .coordinator }
    let others = members.filter { $0.role != .coordinator }

    if let coord = coordinators.first {
      out[coord.name] = CGPoint(x: 0.5, y: 0.14)
    }
    let count = others.count
    guard count > 0 else { return out }

    if count <= 2 {
      for (i, m) in others.enumerated() {
        let x = count == 1 ? 0.5 : (i == 0 ? 0.26 : 0.74)
        out[m.name] = CGPoint(x: x, y: 0.65)
      }
    } else if count <= 4 {
      let coords: [CGPoint] = [
        CGPoint(x: 0.22, y: 0.46),
        CGPoint(x: 0.78, y: 0.46),
        CGPoint(x: 0.34, y: 0.80),
        CGPoint(x: 0.77, y: 0.80),
      ]
      for (i, m) in others.enumerated() {
        out[m.name] = coords[i]
      }
    } else {
      let radiusX = 0.36
      let radiusY = 0.33
      let centerY = 0.58
      for (i, m) in others.enumerated() {
        let angle = (.pi * 2 * Double(i) / Double(count)) - .pi / 2
        out[m.name] = CGPoint(
          x: min(0.84, max(0.16, 0.5 + radiusX * cos(angle))),
          y: min(0.86, max(0.32, centerY + radiusY * sin(angle)))
        )
      }
    }
    return out
  }

  private func togglePlayback() {
    if playing {
      stopPlayback()
      return
    }
    guard totalSteps > 1 else { return }
    if isLive { stepIndex = 1 }
    playing = true
    playTask = Task {
      while !Task.isCancelled && playing {
        try? await Task.sleep(for: .milliseconds(900))
        guard !Task.isCancelled else { break }
        if effectiveStep < totalSteps {
          stepIndex = effectiveStep + 1
        } else {
          stepIndex = nil
          playing = false
          break
        }
      }
    }
  }

  private func stopPlayback() {
    playing = false
    playTask?.cancel()
    playTask = nil
  }
}
