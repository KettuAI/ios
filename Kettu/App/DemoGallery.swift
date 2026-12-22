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
      let bots = BotsGallery.hosts()
      let panel = PanelGallery.hosts()
      let mac = DemoChannel(
        first: home[0].client.channel,
        owners: [
          "usage.": channel(usage), "artifacts.": channel(ArtifactsGallery.hosts()),
          "routines.": routines.mac, "sessions.requests#s-": routines.mac, "bots.": channel(bots),
          "market.": channel(market), "plugins.": channel(market), "mcp.": channel(market),
          "skills.": channel(market), "settings.": channel(market), "workflows.": channel(market), "tasks.": tasks.mac,
          "git.": channel(panel), "terminals.": channel(panel), "devices.": channel(panel),
        ].compactMapValues { $0 },
        // The Bots' own chats and work are sessions of theirs, and what made an artifact is one too.
        joined: ["sessions.list": ["bots.", "artifacts.", "tasks."], "tasks.list": ["tasks."]],
        load: load(
          cpu: 34, cores: 12, used: 24.5, of: 36, free: 412, disk: 994, down: 1_200_000, up: 84_000, watts: 18,
          battery: 86), reach: .direct(DirectAddress(host: "192.168.1.20", port: 4400)))
      let macbook = HostModel(
        info: HostInfo(id: "gallery-macbook", name: "MacBook Pro", kind: .laptop, system: "macOS", version: "0.2.4"),
        channel: mac)
      guard !one, home.count > 1 else { return [macbook] }
      let box = DemoChannel(
        first: home[1].client.channel,
        owners: [
          "usage.": channel(usage, 1), "routines.": routines.box, "tasks.": tasks.box, "bots.": channel(bots, 1),
          "market.": MarketplaceGallery.box, "mcp.": MarketplaceGallery.box, "skills.": MarketplaceGallery.box,
          "settings.": MarketplaceGallery.box, "plugins.": MarketplaceGallery.box,
        ].compactMapValues { $0 },
        joined: ["sessions.list": ["bots.", "tasks."], "tasks.list": ["tasks."]],
        load: load(
          cpu: 91, cores: 16, used: 52.5, of: 64, tight: true, free: 1300, disk: 2000, down: 8_600_000, up: 2_100_000,
          watts: 142), reach: .relay(origin: CloudServices.current.relay, region: "Tokyo"))
      let studio = ComputersGallery.answers()
      return [
        macbook,
        HostModel(
          info: HostInfo(id: "gallery-box", name: "build-box", kind: .server, system: "Linux", version: "0.2.4"),
          channel: box),
        HostModel(
          info: HostInfo(id: "gallery-studio", name: "Studio PC", kind: .desktop, system: "Windows", version: "0.2.3"),
          channel: FixtureChannel(
            answers: studio.filter { !$0.key.hasPrefix("sessions.") }.merging(BotsGallery.studio) { $1 }, offline: true)
        ),
      ]
    }

    /// How busy a computer is, sizes in gigabytes.
    private static func load(
      cpu: Double, cores: Double, used: Double, of total: Double, tight: Bool = false, free: Double, disk: Double,
      down: Double, up: Double, watts: Double, battery: Double? = nil
    ) -> JSONValue {
      let gigabyte = 1_000_000_000.0
      let gibibyte = 1_073_741_824.0
      var load: [String: JSONValue] = [
        "at": .double(Date.now.timeIntervalSince1970 * 1000),
        "cpu": .object(["percent": .double(cpu), "cores": .double(cores)]),
        "memory": .object([
          "used": .double(used * gibibyte), "total": .double(total * gibibyte),
          "state": .string(tight ? "tight" : "plenty"),
        ]),
        "disk": .object(["name": .string("Data"), "free": .double(free * gigabyte), "total": .double(disk * gigabyte)]),
        "network": .object(["receivePerSecond": .double(down), "sendPerSecond": .double(up)]),
        "power": .object(["systemWatts": .double(watts)]),
      ]
      if let battery {
        load["battery"] = .object([
          "percent": .double(battery), "charging": .bool(false), "onBattery": .bool(true), "minutesLeft": .double(300),
        ])
      }
      return .object(["load": .object(load)])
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

    private let load: JSONValue

    init(
      first: any HostChannel, owners: [String: any HostChannel], joined: [String: [String]], load: JSONValue,
      reach: HostReach
    ) {
      self.load = load
      self.first = first
      self.owners = owners
      self.joined = joined
      (stream, events) = AsyncStream.makeStream(of: ChannelMessage.self)
      events.yield(.features([HostLoadProtocol.feature]))
      events.yield(.reach(reach))
      events.yield(.state(.connected))
      for channel in [first] + owners.sorted(by: { $0.key < $1.key }).map(\.value) {
        Task { [events] in
          for await message in channel.messages() {
            switch message {
            case .state, .reach: continue
            case .features(let features): events.yield(.features(features.union([HostLoadProtocol.feature])))
            default: events.yield(message)
            }
          }
        }
      }
    }

    func messages() -> AsyncStream<ChannelMessage> { stream }

    func request(_ method: String, _ params: JSONValue) async throws -> JSONValue {
      if method == "host.load.watch" { return load }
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
      if let made = await made(method, params) { return made }
      throw refusal ?? HostRequestError(code: "unknown_method", message: method)
    }

    /// A thread for a session the galleries only list, and what a search finds in them.
    private func made(_ method: String, _ params: JSONValue) async -> JSONValue? {
      guard ["sessions.open", "sessions.snapshot", "sessions.watch", "sessions.search"].contains(method),
        case .array(let rows)? = try? await request("sessions.list", .null)
      else { return nil }
      if method == "sessions.watch" { return .null }
      if method == "sessions.search" {
        return await SessionGallery.search(params["query"]?.stringValue ?? "", in: rows)
      }
      guard let id = params["sessionId"], let row = rows.first(where: { $0["id"] == id }),
        let snapshot = await PanelGallery.snapshot()
      else { return nil }
      var waiting: [JSONValue] = []
      if case .array(let entries)? = (try? await request("sessions.requests", params))?["entries"] { waiting = entries }
      return await SessionGallery.open(
        row, like: snapshot, waiting: waiting, now: Date.now.timeIntervalSince1970 * 1000)
    }
  }
#endif
