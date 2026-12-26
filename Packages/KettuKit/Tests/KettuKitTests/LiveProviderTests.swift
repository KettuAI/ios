import Synchronization
import Testing

@testable import KettuKit

/// Keeps one provider as a host does: an update replaces the fields it is given.
private final class ProviderHost: HostChannel {
  private let kept: Mutex<HostModelProvider?>
  private let refuses = Mutex(false)

  init(_ provider: HostModelProvider) {
    kept = Mutex(provider)
  }

  var provider: HostModelProvider? { kept.withLock { $0 } }
  func change(_ edit: (inout HostModelProvider?) -> Void) { kept.withLock { edit(&$0) } }
  func refuseUpdates() { refuses.withLock { $0 = true } }

  func request(_ method: String, _ params: JSONValue) async throws -> JSONValue {
    await Task.yield()
    if method == "providers.update" {
      if refuses.withLock({ $0 }) { throw HostRequestError(code: "refused", message: "No") }
      let models: [ProviderModel]? = try params["patch"]?["models"]?.decode()
      kept.withLock { if let models { $0?.models = models } }
    }
    guard let provider else { return .null }
    return try JSONValue(encoding: provider)
  }

  func messages() -> AsyncStream<ChannelMessage> { AsyncStream { $0.finish() } }
}

@MainActor struct LiveProviderTests {
  private let opened = HostModelProvider(
    id: "p", name: "Relay", endpoints: ProviderEndpoints(chat: "https://a.example/v1"),
    models: [ProviderModel(id: "one"), ProviderModel(id: "two")])

  nonisolated private func turn(_ id: String, on: Bool) -> LiveProvider.ModelsChange {
    { models in
      guard let index = models.firstIndex(where: { $0.id == id }) else { return }
      models[index].enabled = on
    }
  }

  @Test func aChangeIsMadeToTheListTheComputerHasNow() async throws {
    let host = ProviderHost(opened)
    let live = LiveProvider(opened, client: HostClient(channel: host))
    host.change { $0?.models.append(ProviderModel(id: "three", enabled: false)) }

    _ = try await live.change(turn("one", on: false))

    #expect(host.provider?.models.map(\.id) == ["one", "two", "three"])
    #expect(host.provider?.models.map(\.enabled) == [false, true, false])
    #expect(live.provider == host.provider)
  }

  @Test func twoChangesAtOnceBothStay() async throws {
    let host = ProviderHost(opened)
    let live = LiveProvider(opened, client: HostClient(channel: host))

    let first = Task { try await live.change(turn("one", on: false)) }
    let second = Task { try await live.change(turn("two", on: false)) }
    _ = try await first.value
    _ = try await second.value

    #expect(host.provider?.models.map(\.enabled) == [false, false])
    #expect(live.provider.models.map(\.enabled) == [false, false])
  }

  @Test func aRefusedChangeIsTakenBack() async throws {
    let host = ProviderHost(opened)
    let live = LiveProvider(opened, client: HostClient(channel: host))
    host.refuseUpdates()

    await #expect(throws: HostRequestError.self) { try await live.change(turn("one", on: false)) }

    #expect(live.provider.models.map(\.enabled) == [true, true])
  }

  @Test func aRemovedProviderIsReportedAsGone() async throws {
    let host = ProviderHost(opened)
    let live = LiveProvider(opened, client: HostClient(channel: host))
    host.change { $0 = nil }

    #expect(try await live.read() == nil)
    #expect(try await live.change(turn("one", on: false)) == nil)
  }

  @Test func editSendsOnlyWhatWasChanged() {
    var now = opened
    now.name = "Renamed"
    now.endpoints.anthropic = "https://b.example"
    now.authKind = .xApiKey
    var edit = ProviderDetailsEdit()
    #expect(edit.patch(for: now) == nil)

    var typed = edit.endpoints(of: opened)
    typed.chat = "https://c.example/v1"
    edit.setEndpoints(typed, on: opened)

    #expect(edit.name(of: now) == "Renamed")
    #expect(edit.auth(of: now) == .xApiKey)
    #expect(
      edit.patch(for: now)
        == ProviderUpdatePatch(
          endpoints: ProviderEndpoints(anthropic: "https://b.example", chat: "https://c.example/v1")))
  }

  @Test func editThatIsUndoneSendsNothing() {
    var edit = ProviderDetailsEdit()
    edit.setName("Rela", on: opened)
    edit.setName("Relay", on: opened)
    edit.setAuth(.none, on: opened)
    edit.setAuth(.bearer, on: opened)
    #expect(edit == ProviderDetailsEdit())
  }
}
