#if DEBUG
  import KettuKit
  import SwiftUI

  /// The whole app on made-up data: `-KettuGallery demo` joins what the pages' own galleries
  /// answer into one MacBook Pro, with build-box and an offline Studio PC beside it, so a walk
  /// through the app meets no empty page. `-KettuDemoOne YES` leaves the MacBook Pro alone.
  enum DemoGallery {
    nonisolated static var isOn: Bool { UserDefaults.standard.string(forKey: "KettuGallery") == "demo" }
    private static var one: Bool { UserDefaults.standard.bool(forKey: "KettuDemoOne") }

    @MainActor static func hosts() -> [HostModel] {
      func channel(_ hosts: [HostModel], _ index: Int = 0) -> (any HostChannel)? {
        hosts.indices.contains(index) ? hosts[index].client.channel : nil
      }
      let home = HomeGallery.hosts()
      let usage = UsageGallery.hosts()
      let market = MarketplaceGallery.hosts()
      let routines = RoutinesGallery.demo()
      let tasks = LibraryGallery.tasks()
      let mac = DemoChannel(
        first: home[0].client.channel,
        owners: [
          "usage.": channel(usage), "artifacts.": channel(ArtifactsGallery.hosts()),
          "routines.": routines.mac, "sessions.requests#s-": routines.mac, "bots.": channel(BotsGallery.hosts()),
          "market.": channel(market), "plugins.": channel(market), "mcp.": channel(market),
          "skills.": channel(market), "settings.": channel(market), "workflows.": channel(market), "tasks.": tasks.mac,
        ].compactMapValues { $0 },
        // The Bots' own chats and work are sessions of theirs, and what made an artifact is one too.
        joined: ["sessions.list": ["bots.", "artifacts.", "tasks."], "tasks.list": ["tasks."]])
      let macbook = HostModel(
        info: HostInfo(id: "gallery-macbook", name: "MacBook Pro", kind: .laptop, system: "macOS", version: "0.2.4"),
        channel: mac)
      guard !one, home.count > 1 else { return [macbook] }
      let box = DemoChannel(
        first: home[1].client.channel,
        owners: [
          "usage.": channel(usage, 1), "routines.": routines.box, "tasks.": tasks.box,
          "market.": MarketplaceGallery.box, "mcp.": MarketplaceGallery.box, "skills.": MarketplaceGallery.box,
          "settings.": MarketplaceGallery.box, "plugins.": MarketplaceGallery.box,
        ].compactMapValues { $0 },
        joined: ["sessions.list": ["tasks."], "tasks.list": ["tasks."]])
      let studio = ComputersGallery.answers()
      return [
        macbook,
        HostModel(
          info: HostInfo(id: "gallery-box", name: "build-box", kind: .server, system: "Linux", version: "0.2.4"),
          channel: box),
        HostModel(
          info: HostInfo(id: "gallery-studio", name: "Studio PC", kind: .desktop, system: "Windows", version: "0.2.3"),
          channel: FixtureChannel(answers: studio.filter { !$0.key.hasPrefix("sessions.") }, offline: true)),
      ]
    }

    @MainActor static func stage(_ app: AppModel) {
      app.account.showGallery(YouGallery.account(), clients: YouGallery.clients(.now))
    }
  }

  /// One computer that answers from several: a method goes to the channel that owns its prefix, or
  /// that of the method and its session, "sessions.requests#s-", else to the first, and to the
  /// others in turn when that one does not know it.
  private final class DemoChannel: HostChannel {
    private let first: any HostChannel
    private let owners: [String: any HostChannel]
    /// Lists whose answers are joined from the first channel and those of some prefixes.
    private let joined: [String: [String]]
    private let stream: AsyncStream<ChannelMessage>
    private let events: AsyncStream<ChannelMessage>.Continuation

    init(first: any HostChannel, owners: [String: any HostChannel], joined: [String: [String]]) {
      self.first = first
      self.owners = owners
      self.joined = joined
      (stream, events) = AsyncStream.makeStream(of: ChannelMessage.self)
      events.yield(.state(.connected))
      for channel in [first] + owners.sorted(by: { $0.key < $1.key }).map(\.value) {
        Task { [events] in
          for await message in channel.messages() {
            if case .state = message { continue }
            events.yield(message)
          }
        }
      }
    }

    func messages() -> AsyncStream<ChannelMessage> { stream }

    func request(_ method: String, _ params: JSONValue) async throws -> JSONValue {
      if let prefixes = joined[method] {
        guard case .array(var rows) = try await first.request(method, params) else {
          return try await first.request(method, params)
        }
        for other in prefixes.compactMap({ owners[$0] }) {
          guard case .array(let more)? = try? await other.request(method, params) else { continue }
          let known = Set(rows.compactMap { $0["id"]?.stringValue })
          rows += more.filter { !known.contains($0["id"]?.stringValue ?? "") }
        }
        return .array(rows)
      }
      let call = "\(method)#\(params["sessionId"]?.stringValue ?? "")"
      let owner = owners.first { call.hasPrefix($0.key) }?.value
      var refusal: (any Error)?
      for channel in [owner, first].compactMap({ $0 }) + owners.sorted(by: { $0.key < $1.key }).map(\.value) {
        do {
          return try await channel.request(method, params)
        } catch let error as HostRequestError where error.code == "unknown_method" {
          refusal = refusal ?? error
        }
      }
      throw refusal ?? HostRequestError(code: "unknown_method", message: method)
    }
  }
#endif
