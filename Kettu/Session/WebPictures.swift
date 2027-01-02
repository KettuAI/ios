import KettuKit
import SwiftUI

/// What is known of the pictures on the web that a session's replies show. The computer gets them
/// and keeps them with the session; the app asks the computer, never the site.
final class WebPictures {
  enum State: Equatable {
    /// Not there. One that waits for the user does not load by itself.
    case idle(Wait?)
    case loading
    case saved(Copy)
    case failed(RemoteImageFailure, status: Int?)
    /// The computer runs a Kettu that cannot get pictures.
    case unavailable
  }

  enum Wait: Equatable {
    /// The user stopped it, or its kept copy is gone.
    case user
    /// Its reply shows as many as load by themselves already.
    case many
  }

  /// The copy the computer keeps with the session.
  struct Copy: Equatable {
    let hash: String
    let mimeType: String
    /// In pixels; nil for a format whose header does not tell.
    let size: CGSize?
  }

  /// Whether pictures whose address is a risk load like any other, on this device.
  static let letsAllKey = "replies.showsRiskyPictures"

  private let client: HostClient
  private let sessionId: String
  /// By address; one not looked for yet has none.
  private let states = ObservedByKey<String, State>()
  /// The last question about each, so an answer that comes after a newer one is dropped.
  private var asking: [String: UUID] = [:]

  init(client: HostClient, sessionId: String) {
    self.client = client
    self.sessionId = sessionId
  }

  subscript(address: String) -> State? { states[address] }

  /// Looks for the kept copy, which asks no site.
  func find(_ address: String) {
    guard asking[address] == nil else { return }
    request(address, asking: false)
  }

  /// Gets a picture.
  func load(_ address: String) {
    switch states[address] {
    case .loading, .saved: return
    default: request(address, asking: true)
    }
  }

  /// Leaves a picture to the user, as the reply already shows as many as load by themselves.
  func hold(_ address: String) {
    states[address] = .idle(.many)
  }

  func cancel(_ address: String) {
    asking[address] = nil
    states[address] = .idle(.user)
    Task { [client, sessionId] in try? await client.cancelRemoteImage(sessionId, url: address) }
  }

  /// The kept copy could not be read, or is no picture this device can draw.
  func drop(_ address: String, broken: Bool) {
    states[address] = broken ? .failed(.unsupported, status: nil) : .idle(.user)
  }

  private func request(_ address: String, asking asks: Bool) {
    let mine = UUID()
    asking[address] = mine
    if asks { states[address] = .loading }
    Task {
      let next: State?
      do {
        next = Self.state(try await client.remoteImage(sessionId, url: address, asking: asks), asked: asks)
      } catch let error as HostRequestError where error.unknownMethod {
        next = .unavailable
      } catch let error as HostRequestError where !error.lostComputer {
        next = asks ? .failed(.unreachable, status: nil) : .idle(nil)
      } catch {
        // That says nothing of the picture, which is looked for again once the computer is back.
        next = nil
      }
      guard asking[address] == mine else { return }
      asking[address] = nil
      states[address] = next
    }
  }

  private static func state(_ answer: RemoteImageAnswer, asked: Bool) -> State {
    switch answer {
    case .saved(let hash, let mimeType, let width, let height):
      var size: CGSize?
      if let width, let height, width > 0, height > 0 { size = CGSize(width: width, height: height) }
      return .saved(Copy(hash: hash, mimeType: mimeType, size: size))
    case .failed(let reason, let status): return .failed(reason, status: status)
    case .unloaded: return .idle(asked ? .user : nil)
    }
  }

  private static var risks: [String: AddressRisk?] = [:]

  /// What an address seems to carry, worked out once.
  static func risk(_ address: String) -> AddressRisk? {
    if let known = risks[address] { return known }
    if risks.count >= 500 { risks.removeAll() }
    let risk = AddressRisk(address)
    risks[address] = .some(risk)
    return risk
  }
}

extension HostRequestError {
  /// The computer went out of reach before it answered.
  fileprivate var lostComputer: Bool { ["offline", "host_restarted", "timeout"].contains(code) }
}

extension WebPicture {
  /// Its site, for a sentence: a long one is cut at its start, since its end says whose it is.
  var site: String {
    let host = URL(string: address)?.host(percentEncoded: false) ?? ""
    return host.count > 48 ? "…" + host.suffix(47) : host
  }

  /// The kept copy as the viewer shows it, named after the file in its address, or after what the
  /// reply calls it.
  func item(_ copy: WebPictures.Copy, sessionId: String) -> MediaItem {
    let file = URL(string: address)?.lastPathComponent ?? ""
    let named =
      FilePath.mediaKind(file) == .image
      ? file : (alt.isEmpty ? site : alt) + "." + (CarriedBytes.fileExtension(copy.mimeType) ?? "png")
    return MediaItem(webPicture: copy.hash, name: named, sessionId: sessionId)
  }
}

extension SessionModel {
  /// The pictures on the web a reply shows, in its order.
  func webPictures(of entryId: String) -> [WebPicture] {
    guard case .agent(let entry)? = thread?.entries.first(where: { $0.id == entryId }) else { return [] }
    return Self.webPictures(of: entry)
  }

  static func webPictures(of entry: AgentEntry) -> [WebPicture] {
    guard entry.markdown.contains("![") else { return [] }
    return MarkdownText.webPictures(MarkdownBlock.text(entry.markdown, keep: false))
  }
}

/// Where a reply's pictures belong.
struct WebPictureScope {
  let model: SessionModel
  let entryId: String
  /// Their text is still being written. Nothing is asked for until it is done, as an address being
  /// written says only part of what it holds.
  let writing: Bool
}

/// The pictures on the web that a passage of a reply shows, one under another.
struct WebPicturesView: View {
  let pictures: [WebPicture]
  let scope: WebPictureScope

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      ForEach(Array(pictures.enumerated()), id: \.offset) { _, picture in
        WebPictureView(picture: picture, scope: scope)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// A picture on the web. It loads by itself once its row is near the screen. One whose address seems
/// to carry something waits for the user instead, and so do those past the first many of a reply.
private struct WebPictureView: View {
  let picture: WebPicture
  let scope: WebPictureScope
  @AppStorage(WebPictures.letsAllKey) private var letsAll = false
  @Environment(AppModel.self) private var app: AppModel?

  private struct Step: Equatable {
    let state: WebPictures.State?
    let ready: Bool
    let letsAll: Bool
  }

  private var model: SessionModel { scope.model }

  var body: some View {
    let state = model.webPictures[picture.address]
    let connected = model.host.state.isConnected
    content(state, connected: connected)
      .task(id: Step(state: state, ready: connected && !scope.writing, letsAll: letsAll)) {
        guard connected, !scope.writing else { return }
        switch state {
        case nil: model.webPictures.find(picture.address)
        case .idle(let wait)? where loadsItself(wait): loadItself()
        default: break
        }
      }
  }

  @ViewBuilder
  private func content(_ state: WebPictures.State?, connected: Bool) -> some View {
    switch state {
    case .saved(let copy)?:
      LoadedWebPicture(picture: picture, copy: copy, model: model)
    case .unavailable?:
      LinkChip(uri: picture.address, name: picture.alt)
    case .failed(let reason, let status)?:
      WebPictureFrame(
        picture: picture, title: Text("The picture did not load"), detail: Self.words(reason, status), warns: true
      ) {
        Button("Try again") { model.webPictures.load(picture.address) }.disabled(!connected)
        Button("Open link") { picture.open() }
      }
    case .idle(let wait)? where !loadsItself(wait):
      HeldWebPicture(picture: picture, scope: scope, wait: wait, letsAll: letsAll, allow: allow)
        .disabled(!connected)
    case .loading?:
      ComingWebPicture(picture: picture, offline: !connected, stop: stop)
    case .idle?, nil:
      ComingWebPicture(picture: picture, offline: !connected, stop: nil)
    }
  }

  private func loadsItself(_ wait: WebPictures.Wait?) -> Bool {
    if wait == .user { return false }
    return letsAll || (wait == nil && WebPictures.risk(picture.address) == nil)
  }

  private func loadItself() {
    let first = WebPicture.first(model.webPictures(of: scope.entryId).map(\.address))
    if letsAll || first.contains(picture.address) {
      model.webPictures.load(picture.address)
    } else {
      model.webPictures.hold(picture.address)
    }
  }

  private func stop() {
    model.webPictures.cancel(picture.address)
  }

  /// From now on nothing asks, here and in settings.
  private func allow() {
    letsAll = true
    app?.toast = Toast(message: String(localized: "From now on everything is shown without asking")) {
      UserDefaults.standard.set(false, forKey: WebPictures.letsAllKey)
    }
  }

  private static func words(_ reason: RemoteImageFailure, _ status: Int?) -> Text {
    switch reason {
    case .status:
      guard let status else { return Text("The site can't be reached") }
      let code = String(status)
      return switch status {
      case 404, 410: Text("The picture is gone (\(code))")
      case 401, 403: Text("The site does not allow it (\(code))")
      default: Text("The site had an error (\(code))")
      }
    case .timeout: return Text("No answer after 15 seconds")
    case .tooLarge: return Text("The picture is too large")
    case .unsupported: return Text("It is not a picture Kettu can show")
    case .unreachable: return Text("The site can't be reached")
    case .refused: return Text("The address is not on the public web")
    case .storage: return Text("It could not be saved on the computer")
    }
  }
}

extension WebPicture {
  /// Asks before the address opens, as every link of a reply does.
  fileprivate func open() {
    if let url = URL(string: address) { _ = LinkConfirmation.shared.ask(url) }
  }
}

private struct WebPictureMenu: ViewModifier {
  let picture: WebPicture

  func body(content: Content) -> some View {
    content.contextMenu {
      Button("Open link", image: .external) { picture.open() }
      Button("Copy picture address", image: .copy) { UIPasteboard.general.string = picture.address }
    }
  }
}

/// The frame of a picture that is not there: what about it, and what can be done.
private struct WebPictureFrame<Actions: View>: View {
  let picture: WebPicture
  let title: Text
  var detail: Text?
  var warns = false
  var risk: AddressRisk?
  var spins = false
  /// Hides the words and the buttons, which keep their room.
  var blank = false
  @ViewBuilder let actions: Actions
  @State private var showsAddress = false

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 12, style: .continuous)
    VStack(alignment: .leading, spacing: 6) {
      VStack(spacing: 0) {
        HStack(spacing: 7) {
          if warns {
            Image(icon: .alert).font(Typography.icon(14)).foregroundStyle(Palette.warning)
          }
          if spins { ProgressView().controlSize(.small) }
          title.threadFont(15, .medium, relativeTo: .subheadline).foregroundStyle(Palette.ink)
        }
        if let detail {
          detail.threadFont(13, relativeTo: .footnote).foregroundStyle(Palette.ink2).padding(.top, 3)
        }
        ViewThatFits(in: .horizontal) {
          HStack(spacing: 8) { actions }
          VStack(spacing: 8) { actions }
        }
        .buttonStyle(.secondary)
        .padding(.top, 12)
      }
      .multilineTextAlignment(.center)
      .opacity(blank ? 0 : 1)
      .padding(.horizontal, 16)
      .padding(.vertical, 18)
      .frame(maxWidth: .infinity, minHeight: 132)
      .background(Palette.subtle, in: shape)
      .overlay(shape.strokeBorder(Palette.line, lineWidth: 0.5))
      .contentShape(.contextMenuPreview, shape)
      .modifier(WebPictureMenu(picture: picture))
      HStack(spacing: 10) {
        Text(verbatim: caption).lineLimit(1).truncationMode(.tail).foregroundStyle(Palette.threadFaint)
        if risk != nil {
          Button {
            showsAddress = true
          } label: {
            Text("View address").underline(color: Palette.lineStrong).foregroundStyle(Palette.ink2).fixedSize()
              .padding(.vertical, 12).contentShape(Rectangle()).padding(.vertical, -12)
          }
          .buttonStyle(.plain)
        }
      }
      .threadFont(12.5, relativeTo: .caption)
    }
    .frame(maxWidth: 440, alignment: .leading)
    .drawer(isPresented: $showsAddress) {
      if let risk { RiskyAddress(address: picture.address, risk: risk) }
    }
  }

  private var caption: String {
    let address = picture.address.replacing(/^https?:\/\//.ignoresCase(), with: "")
    return picture.alt.isEmpty ? address : picture.alt + " · " + address
  }
}

/// On its way, or about to be. Nothing shows at first, so a quick one does not flash.
private struct ComingWebPicture: View {
  let picture: WebPicture
  let offline: Bool
  let stop: (() -> Void)?
  @State private var late = false

  var body: some View {
    WebPictureFrame(
      picture: picture, title: offline ? Text("Computer is offline") : Text("Loading…"), spins: !offline, blank: !late
    ) {
      if let stop, !offline { Button("Cancel", action: stop) }
    }
    .task {
      try? await Task.sleep(for: .milliseconds(300))
      withAnimation(.easeOut(duration: 0.2)) { late = true }
    }
  }
}

/// One that waits for the user, with the reason, so it does not read as broken.
private struct HeldWebPicture: View {
  let picture: WebPicture
  let scope: WebPictureScope
  let wait: WebPictures.Wait?
  let letsAll: Bool
  let allow: () -> Void
  @State private var others: [String] = []

  var body: some View {
    let pictures = scope.model.webPictures
    let risk = letsAll ? nil : WebPictures.risk(picture.address)
    let many = wait == .many && risk == nil
    let rest = many ? others.filter { pictures[$0] == .idle(.many) || pictures[$0] == nil } : []
    WebPictureFrame(
      picture: picture, title: Text("This picture is not shown yet"), detail: reason(risk, many),
      warns: risk?.kind == .secret, risk: risk
    ) {
      Button {
        pictures.load(picture.address)
        for address in rest { pictures.load(address) }
      } label: {
        if rest.count > 1 { Text("Show the other \(rest.count)") } else { Text("Show this picture") }
      }
      if risk != nil || many { Button("Always show", action: allow) }
    }
    .task(id: many) {
      guard many else { return }
      let shown = scope.model.webPictures(of: scope.entryId).map(\.address)
      let first = WebPicture.first(shown)
      var seen = Set<String>()
      others = shown.filter { !first.contains($0) && WebPictures.risk($0) == nil && seen.insert($0).inserted }
    }
  }

  private func reason(_ risk: AddressRisk?, _ many: Bool) -> Text? {
    switch risk?.kind {
    case .secret: Text("Its address seems to carry a key. Showing it sends the key to \(picture.site)")
    case .long:
      Text("Its address carries \(risk?.length ?? 0) characters of text. Showing it sends them to \(picture.site)")
    case nil: many ? Text("This reply has more than \(WebPicture.perReply) pictures, so the rest wait") : nil
    }
  }
}

/// The whole address, with what it seems to carry written out and marked.
private struct RiskyAddress: View {
  let address: String
  let risk: AddressRisk
  @State private var copied = false

  var body: some View {
    VStack(spacing: 0) {
      DrawerBar(title: Text("Picture address"))
      Text(marked)
        .font(Typography.mono(13, relativeTo: .footnote))
        .foregroundStyle(Palette.ink2)
        .lineSpacing(3)
        .textSelection(.enabled)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(Palette.codeBlock, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .environment(\.layoutDirection, .leftToRight)
      Button {
        UIPasteboard.general.string = address
        copied = true
      } label: {
        copied ? Text("Copied") : Text("Copy address")
      }
      .buttonStyle(.secondary(.large, fill: true))
      .padding(.top, 14)
    }
    .padding(.horizontal, 16)
    .padding(.bottom, 20)
    .drawerHeight(.fit, fill: Palette.card)
  }

  private var marked: AttributedString {
    let (before, part, after) = risk.parts(of: address)
    var mark = AttributedString(part)
    mark.backgroundColor = Palette.warning.opacity(0.26)
    mark.foregroundColor = Palette.ink
    return AttributedString(before) + mark + AttributedString(after)
  }
}

/// A picture that came, as a file's in the project is drawn, with its size and its site under it.
private struct LoadedWebPicture: View {
  let picture: WebPicture
  let copy: WebPictures.Copy
  let model: SessionModel
  @State private var drawn: FittedPicture?
  @Environment(\.displayScale) private var displayScale

  private struct Load: Equatable {
    let hash: String
    let connected: Bool
  }

  var body: some View {
    let item = picture.item(copy, sessionId: model.id)
    VStack(alignment: .leading, spacing: 6) {
      Group {
        if let drawn {
          InlineMedia.PictureButton(item: item, image: drawn.image, model: model, rowHeight: nil)
            .accessibilityLabel(Text(verbatim: picture.alt.isEmpty ? item.name : picture.alt))
        } else {
          room
        }
      }
      .modifier(WebPictureMenu(picture: picture))
      // What the reply calls it comes before its size where not all of it fits.
      ViewThatFits(in: .horizontal) {
        caption([pixels, picture.site])
        caption([picture.site])
      }
      .threadFont(12.5, relativeTo: .caption)
      .foregroundStyle(Palette.threadFaint)
    }
    .task(id: Load(hash: copy.hash, connected: model.host.state.isConnected)) { await load(item) }
  }

  /// The room it will take, where its size is known.
  private var room: some View {
    let most = InlineMedia.largest
    let size = copy.size ?? CGSize(width: 220, height: 160)
    let scale = min(1, most.width / size.width, most.height / size.height)
    return RoundedRectangle(cornerRadius: 12, style: .continuous)
      .fill(Palette.subtle)
      .aspectRatio(size.width / size.height, contentMode: .fit)
      .frame(maxWidth: size.width * scale, maxHeight: size.height * scale)
  }

  private var pixels: String? {
    (drawn?.pixels ?? copy.size).map { "\(Int($0.width)) × \(Int($0.height))" }
  }

  private func caption(_ facts: [String?]) -> some View {
    let said = facts.compactMap(\.self).joined(separator: " · ")
    return HStack(spacing: 0) {
      if !picture.alt.isEmpty { Text(verbatim: picture.alt).lineLimit(1) }
      Text(verbatim: picture.alt.isEmpty ? said : " · " + said).lineLimit(1).layoutPriority(1)
    }
  }

  private func load(_ item: MediaItem) async {
    guard drawn == nil else { return }
    do {
      drawn = try await MediaLoading.picture(
        item, host: model.host, fitting: InlineMedia.largest, scale: displayScale)
    } catch is CancellationError {
    } catch let error as HostRequestError where !error.lostComputer {
      // Its file is gone, so it waits for the user again.
      model.webPictures.drop(picture.address, broken: false)
    } catch is MediaFailure {
      model.webPictures.drop(picture.address, broken: true)
    } catch {
      // It is read again once the computer is back.
    }
  }
}
