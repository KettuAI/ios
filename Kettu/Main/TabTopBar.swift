import KettuKit
import SwiftUI

/// What a tab's top bar search button does: the app's search, the tab's own, or nothing where it
/// steps aside. A tab with nothing to search puts its own action there, such as New routine.
enum TabBarSearch {
  case app, hidden
  case own(() -> Void)
  case action(icon: ImageResource, label: LocalizedStringKey, () -> Void)
}

/// A tab root's own top bar (`.topbar`): the account at the left, which opens Settings, and the
/// tab's actions at the right, all on Liquid Glass; once content scrolls under it the bar turns to
/// solid glass. The tab's opening sentence (`TabHello`) goes under it, in the page, with the
/// computer scope (`ComputerLine`) above its title.
struct TabTopBar<Actions: View>: View {
  typealias Search = TabBarSearch

  var search = Search.app
  /// Actions before search, such as Home's Overview.
  @ViewBuilder var actions: Actions
  @Environment(AppModel.self) private var app

  var body: some View {
    HStack(spacing: 10) {
      Button {
        app.open(.settings)
      } label: {
        let profile = app.account.account?.profile
        AccountAvatar(name: profile?.name ?? profile?.email, url: profile?.avatarURL, size: 36)
      }
      .buttonStyle(.plain)
      .accessibilityLabel("You")
      Spacer(minLength: 0)
      actions
      switch search {
      case .hidden: EmptyView()
      case .app: GlassButton(.search, label: "Search") { app.open(.search) }
      case .own(let action): GlassButton(.search, label: "Search", action: action)
      case .action(let icon, let label, let action): GlassButton(icon, label: label, action: action)
      }
    }
    .padding(.horizontal, 16)
    .frame(height: 52)
  }
}

extension TabTopBar where Actions == EmptyView {
  init(search: Search = .app) {
    self.init(search: search) { EmptyView() }
  }
}

extension View {
  /// Puts `TabTopBar` over a tab's root page in place of the navigation bar.
  /// `overview` puts Home's Overview button before search.
  func tabTopBar(search: TabBarSearch = .app, overview: Bool = false) -> some View {
    modifier(
      TabTopBarModifier(search: search) {
        if overview { OverviewButton() }
      })
  }

  /// Puts `TabTopBar` with the tab's own actions before search over a tab's root page.
  func tabTopBar<Actions: View>(search: TabBarSearch = .app, @ViewBuilder actions: @escaping () -> Actions)
    -> some View
  {
    modifier(TabTopBarModifier(search: search, actions: actions))
  }
}

private struct TabTopBarModifier<Actions: View>: ViewModifier {
  let search: TabBarSearch
  @ViewBuilder let actions: () -> Actions
  @State private var scrolled = false

  func body(content: Content) -> some View {
    content
      .environment(\.showsComputerLine, true)
      .toolbar(.hidden, for: .navigationBar)
      .overlay(alignment: .bottom) {
        // 仅 iOS 26+ 悬浮玻璃底栏需要底部淡出遮罩以防下方图表染色。
        if #available(iOS 26.0, *) {
          LinearGradient(
            stops: [
              .init(color: Palette.app.opacity(0), location: 0), .init(color: Palette.app, location: 0.2),
              .init(color: Palette.app, location: 1),
            ], startPoint: .top, endPoint: .bottom
          )
          .ignoresSafeArea(edges: .bottom)
          .frame(height: 0)
          .allowsHitTesting(false)
        }
      }
      .onScrollGeometryChange(for: Bool.self) {
        $0.contentOffset.y + $0.contentInsets.top > 4
      } action: { _, now in
        scrolled = now
      }
      .safeAreaInset(edge: .top, spacing: 0) {
        TabTopBar(search: search, actions: actions)
          .background {
            // 未滚动时完全移除 .bar 模糊与渐变遮罩层，避免静止状态下常驻离屏模糊合成。
            if scrolled {
              Rectangle()
                .fill(.bar)
                .mask {
                  LinearGradient(
                    stops: [.init(color: .black, location: 0.82), .init(color: .clear, location: 1)], startPoint: .top,
                    endPoint: .bottom)
                }
                .ignoresSafeArea(edges: .top)
                .transition(.opacity)
                .allowsHitTesting(false)
            }
          }
          .animation(.easeOut(duration: 0.15), value: scrolled)
      }
  }
}

/// The Overview's glass button, its number the rows ready to deliver or waiting for an answer.
private struct OverviewButton: View {
  @Environment(AppModel.self) private var app

  var body: some View {
    let count = OverviewRow.badge(app.hosts)
    GlassButton(.overview, label: "Overview") { app.open(.overview) }
      .overlay(alignment: .topTrailing) {
        if count > 0 { CountBadge(count: count).offset(x: 3, y: -3).allowsHitTesting(false) }
      }
      .accessibilityValue(count > 0 ? Text(count, format: .number) : Text(verbatim: ""))
  }
}

extension EnvironmentValues {
  /// Set on a tab root under `TabTopBar`, whose opening shows the computer scope above its title.
  @Entry var showsComputerLine = false
}

/// The computer scope above a tab root's title (`.eyeb`): the chosen computer's system mark, full
/// name and its state while it is not connected, or All computers with how many are offline. It
/// filters every tab. A tap opens the sheet of computers; a long press opens the system menu, where
/// a finger slides onto a computer.
struct ComputerLine: View {
  @Environment(AppModel.self) private var app
  @State private var picking = false

  var body: some View {
    let host = app.hostFilter.flatMap(app.host)
    Menu {
      ComputerMenuItems()
    } label: {
      label(host)
    } primaryAction: {
      picking = true
    }
    .menuOrder(.fixed)
    .menuIndicator(.hidden)
    .buttonStyle(.plain)
    .tint(Palette.ink)
    .sheet(isPresented: $picking) { ComputerPickerSheet() }
    .accessibilityLabel(Text("Computers"))
    .accessibilityValue(host.map { Text(verbatim: $0.displayName) } ?? Text("All computers"))
  }

  private func label(_ host: HostModel?) -> some View {
    let hosts = app.hosts
    return HStack(spacing: 5) {
      if let host {
        HostIcon(host.info, size: 13, relativeTo: .subheadline)
          .opacity(host.signal == .offline ? 0.45 : 1)
        Text(verbatim: host.displayName).lineLimit(1)
        if host.signal != .online || host.needsKettuUpdate {
          if host.signal == .reconnecting {
            TimelineView(.periodic(from: .now, by: 30)) { context in state(host, at: context.date) }
          } else {
            state(host, at: .now)
          }
        }
      } else if hosts.isEmpty {
        Text("No computer yet")
      } else {
        Image(icon: .layers).font(Typography.icon(14))
        Text("All computers")
        let offline = hosts.count { $0.signal == .offline }
        if offline > 0 {
          dot
          Text("\(offline) offline").fontWeight(.regular).foregroundStyle(Palette.ink3).fixedSize()
        }
      }
      Image(icon: .chevronDown).font(Typography.icon(12)).foregroundStyle(Palette.ink3).padding(.leading, 1)
    }
    .font(Typography.scaled(14, .medium, relativeTo: .subheadline))
    .foregroundStyle(Palette.ink2)
    .frame(minHeight: 30)
    .contentShape(Rectangle())
  }

  /// How the computer stands while it is not connected: amber while it is being reached or needs a
  /// Kettu update, red when it cannot connect, gray while it is offline.
  private func state(_ host: HostModel, at now: Date) -> some View {
    return HStack(spacing: 5) {
      dot
      ComputerDot(host: host, size: 7)
      Text(verbatim: host.pickerConnection(at: now)).fontWeight(.regular).foregroundStyle(tone(host)).lineLimit(1)
    }
    .fixedSize()
  }

  private func tone(_ host: HostModel) -> Color {
    if host.needsKettuUpdate { return Palette.warning }
    switch host.signal {
    case .failed: return Palette.danger
    case .offline: return Palette.ink3
    default: return Palette.warning
    }
  }

  private var dot: some View { Text(verbatim: "·").foregroundStyle(Palette.faint) }
}

struct HostFilterChips: View {
  @Environment(AppModel.self) private var app
  @Namespace private var chips
  /// Non-observed storage for chip frames read only during scrub gestures, avoiding layout feedback loops.
  @State private var chipFrames = ChipFramesBox()
  @State private var scrubFrom: Int?
  /// Stays true a moment after a scrub so the chip under the lifted finger does not also fire.
  @State private var scrubbed = false

  private final class ChipFramesBox {
    var frames: [Int: CGRect] = [:]
  }

  /// More chips than this scroll, and no longer scrub.
  private static let fitting = 4

  private var order: [String?] { [nil] + app.hosts.map(\.id) }

  var body: some View {
    Group {
      if app.hosts.count > Self.fitting {
        ScrollView(.horizontal) { row }
          .scrollIndicators(.hidden)
          .scrollClipDisabled()
      } else {
        row.simultaneousGesture(scrub)
      }
    }
    .sensoryFeedback(.selection, trigger: app.hostFilter)
  }

  private var row: some View {
    HStack(spacing: 4) {
      chip(0, key: nil, name: String(localized: "All"), signal: nil) {
        Image(icon: .layers)
      }
      ForEach(Array(app.hosts.enumerated()), id: \.element.id) { index, host in
        chip(index + 1, key: host.id, name: host.displayName, signal: host.signal) {
          HostIcon(host.info, size: 15, relativeTo: .subheadline)
        }
      }
    }
    .coordinateSpace(.named("chips"))
  }

  private func chip<Symbol: View>(
    _ index: Int, key: String?, name: String, signal: HostSignal?, @ViewBuilder symbol: () -> Symbol
  ) -> some View {
    HostChip(
      name: name, signal: signal, on: app.hostFilter == key, space: chips, lifted: scrubFrom != nil,
      action: { if !scrubbed { choose(key) } }, symbol: symbol
    )
    .onGeometryChange(for: CGRect.self) {
      $0.frame(in: .named("chips"))
    } action: { frame in
      guard GeometrySafety.isValidRect(frame) else { return }
      chipFrames.frames[index] = frame
    }
  }

  private func choose(_ next: String?) {
    withAnimation(.spring(response: 0.38, dampingFraction: 0.82)) { app.hostFilter = next }
  }

  private var scrub: some Gesture {
    DragGesture(minimumDistance: 6, coordinateSpace: .named("chips"))
      .onChanged { drag in
        let order = order
        guard !order.isEmpty else { return }
        if scrubFrom == nil {
          // Chips change width as the choice moves, so steps are counted from where the finger
          // went down, one collapsed chip's width each, instead of hit-testing the live frames.
          scrubFrom =
            chipFrames.frames.first { $0.value.insetBy(dx: -2, dy: -8).contains(drag.startLocation) }?.key
            ?? order.firstIndex(of: app.hostFilter) ?? 0
          scrubbed = true
        }
        let delta = drag.translation.width.isFinite ? Double(drag.translation.width) / 42.0 : 0
        let index = GeometrySafety.safeInt(Double(scrubFrom ?? 0) + delta, in: 0...(order.count - 1))
        if order[index] != app.hostFilter { choose(order[index]) }
      }
      .onEnded { _ in
        withAnimation(.spring(response: 0.3, dampingFraction: 0.7)) { scrubFrom = nil }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { scrubbed = false }
      }
  }
}

/// One choice of the computer filter: its symbol, with a green dot while the computer is online
/// and faint while it is offline; chosen, it opens into a white chip with the name.
struct HostChip<Symbol: View>: View {
  let name: String
  /// The computer's state; nil for the chip of all computers.
  let signal: HostSignal?
  let on: Bool
  let space: Namespace.ID
  /// While the filter is scrubbed the chosen chip lifts a little under the finger.
  var lifted = false
  let action: () -> Void
  @ViewBuilder var symbol: Symbol

  var body: some View {
    Button(action: action) {
      HStack(spacing: on && signal != nil ? 10 : 6) {
        symbol
          .font(.system(size: 15, weight: on ? .medium : .regular))
          .opacity(signal == .offline ? 0.45 : 1)
          .overlay(alignment: .topTrailing) {
            if let signal { ConnectionMark(signal: signal, size: 6).offset(x: 5, y: -4) }
          }
        if on {
          Text(name).font(.subheadline.weight(.medium)).lineLimit(1).frame(maxWidth: 150)
            .fixedSize()
            .transition(.opacity.combined(with: .scale(scale: 0.85, anchor: .leading)))
        }
      }
      .foregroundStyle(
        on ? AnyShapeStyle(.primary) : AnyShapeStyle(.secondary)
      )
      .padding(.horizontal, on ? 12 : 9)
      .frame(height: 34)
      .background {
        if on {
          Capsule().fill(Palette.raised)
            .shadow(color: .black.opacity(lifted ? 0.16 : 0.08), radius: lifted ? 8 : 3, y: lifted ? 3 : 1)
            .matchedGeometryEffect(id: "chip", in: space)
            .scaleEffect(lifted ? 1.07 : 1)
        }
      }
      .contentShape(Capsule())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(name)
    .accessibilityValue(Text(verbatim: signal?.name ?? ""))
    .accessibilityAddTraits(on ? .isSelected : [])
  }
}
