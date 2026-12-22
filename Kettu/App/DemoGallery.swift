#if DEBUG
  import KettuKit
  import SwiftUI

  /// The whole app on made-up data: `-KettuGallery demo` joins what the pages' own galleries
  /// answer into one MacBook Pro, with build-box and an offline Studio PC beside it, so a walk
  /// through the app meets no empty page. `-KettuDemoOne YES` leaves the MacBook Pro alone.
  enum DemoGallery {
    static var isOn: Bool { UserDefaults.standard.string(forKey: "KettuGallery") == "demo" }
    private static var one: Bool { UserDefaults.standard.bool(forKey: "KettuDemoOne") }

    @MainActor static func hosts() -> [HostModel] {
      func channel(_ hosts: [HostModel], _ index: Int = 0) -> (any HostChannel)? {
        hosts.indices.contains(index) ? hosts[index].client.channel : nil
      }
      let home = HomeGallery.hosts()
      let usage = UsageGallery.hosts()
      let mac = DemoChannel(
        first: home[0].client.channel,
        owners: [
          "usage.": channel(usage), "artifacts.": channel(ArtifactsGallery.hosts()),
          "routines.": channel(RoutinesGallery.hosts()), "bots.": channel(BotsGallery.hosts()),
          "market.": channel(MarketplaceGallery.hosts()), "plugins.": channel(MarketplaceGallery.hosts()),
          "mcp.": channel(MarketplaceGallery.hosts()), "skills.": channel(MarketplaceGallery.hosts()),
        ].compactMapValues { $0 }.merging(itself(.macbook)) { $1 },
        // The Bots' own chats and work are sessions of theirs.
        joined: ["sessions.list": "bots."])
      let macbook = HostModel(
        info: HostInfo(id: "gallery-macbook", name: "MacBook Pro", kind: .laptop, system: "macOS", version: "0.2.4"),
        channel: mac)
      guard !one, home.count > 1 else { return [macbook] }
      let box = DemoChannel(
        first: home[1].client.channel,
        owners: ["usage.": channel(usage, 1)].compactMapValues { $0 }.merging(itself(.box)) { $1 }, joined: [:])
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

    /// What the computer says of itself, by the methods it answers.
    private static func itself(_ kind: ComputerFixture.Kind) -> [String: any HostChannel] {
      let fixture = ComputerFixture(kind)
      return Dictionary(uniqueKeysWithValues: ComputerFixture.prefixes.map { ($0, fixture) })
    }

    @MainActor static func stage(_ app: AppModel) {
      app.account.showGallery(YouGallery.account(), clients: YouGallery.clients(.now))
    }
  }

  /// One computer that answers from several: a method goes to the channel that owns its prefix,
  /// else to the first, and to the others in turn when that one does not know it.
  private final class DemoChannel: HostChannel {
    private let first: any HostChannel
    private let owners: [String: any HostChannel]
    /// Lists whose answers are joined from the first channel and the one of a prefix.
    private let joined: [String: String]
    private let stream: AsyncStream<ChannelMessage>
    private let events: AsyncStream<ChannelMessage>.Continuation

    init(first: any HostChannel, owners: [String: any HostChannel], joined: [String: String]) {
      self.first = first
      self.owners = owners
      self.joined = joined
      (stream, events) = AsyncStream.makeStream(of: ChannelMessage.self)
      events.yield(.state(.connected))
      // A channel that owns several prefixes is heard once.
      var heard: Set<ObjectIdentifier> = []
      for channel in [first] + owners.sorted(by: { $0.key < $1.key }).map(\.value)
      where heard.insert(ObjectIdentifier(channel as AnyObject)).inserted {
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
      if let prefix = joined[method], let other = owners[prefix] {
        let own = try await first.request(method, params)
        guard case .array(let rows) = own, case .array(let more)? = try? await other.request(method, params) else {
          return own
        }
        let known = Set(rows.compactMap { $0["id"]?.stringValue })
        return .array(rows + more.filter { !known.contains($0["id"]?.stringValue ?? "") })
      }
      let owner = owners.first { method.hasPrefix($0.key) }?.value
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
