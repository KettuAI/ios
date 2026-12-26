import Foundation
import Observation

/// A provider as its page shows it: what the computer last gave, with the model changes still on
/// their way laid over it. Reads and model changes go one at a time, so each change is made to the
/// list as the computer has it then.
@MainActor @Observable
public final class LiveProvider {
  public typealias ModelsChange = (inout [ProviderModel]) -> Void

  public private(set) var saved: HostModelProvider
  private var pending: [(ticket: Int, change: ModelsChange)] = []
  @ObservationIgnored private var tickets = 0
  @ObservationIgnored private var last: Task<Void, Never>?
  @ObservationIgnored private let client: HostClient

  public init(_ provider: HostModelProvider, client: HostClient) {
    saved = provider
    self.client = client
  }

  public var provider: HostModelProvider {
    var shown = saved
    for item in pending { item.change(&shown.models) }
    return shown
  }

  /// The computer's answer to another request of the page.
  public func take(_ updated: HostModelProvider) {
    saved = updated
  }

  /// The provider as the computer has it once the changes before are through; nil when it is gone.
  @discardableResult
  public func read() async throws -> HostModelProvider? {
    try await inTurn { try await self.fetch() }
  }

  /// Makes `change` to the models the computer has now and saves them; nil when the provider is gone.
  public func change(_ change: @escaping ModelsChange) async throws -> HostModelProvider? {
    tickets += 1
    let ticket = tickets
    pending.append((ticket, change))
    defer { pending.removeAll { $0.ticket == ticket } }
    return try await inTurn {
      guard let latest = try await self.fetch() else { return nil }
      var models = latest.models
      change(&models)
      guard models != latest.models else { return latest }
      self.saved = try await self.client.updateProvider(latest.id, patch: ProviderUpdatePatch(models: models))
      return self.saved
    }
  }

  private func fetch() async throws -> HostModelProvider? {
    guard let latest = try await client.getProvider(saved.id) else { return nil }
    saved = latest
    return latest
  }

  private func inTurn<T: Sendable>(_ work: @escaping @MainActor () async throws -> T) async throws -> T {
    let before = last
    let task = Task { @MainActor in
      await before?.value
      return try await work()
    }
    last = Task { _ = await task.result }
    return try await task.value
  }
}

/// What the user changed in Edit provider. It holds the changes, not a copy of the provider, so a
/// field they left alone shows and keeps what the computer has now.
public struct ProviderDetailsEdit: Equatable, Sendable {
  /// A field the user changed, with what it was then: changing it back is no change.
  private struct Change<Value: Equatable & Sendable>: Equatable, Sendable {
    var from: Value
    var to: Value

    static func to(_ value: Value, after old: Change?, live: Value) -> Change? {
      let from = old.map(\.from) ?? live
      return value == from ? nil : Change(from: from, to: value)
    }
  }

  private var name: Change<String>?
  private var auth: Change<ProviderAuthKind>?
  private var anthropic: Change<String?>?
  private var chat: Change<String?>?
  private var responses: Change<String?>?
  private var gemini: Change<String?>?

  public init() {}

  // MARK: What the drawer shows

  public func name(of provider: HostModelProvider) -> String { name?.to ?? provider.name }

  public func auth(of provider: HostModelProvider) -> ProviderAuthKind { auth?.to ?? provider.authKind }

  public func endpoints(of provider: HostModelProvider) -> ProviderEndpoints {
    var endpoints = provider.endpoints
    if let anthropic { endpoints.anthropic = anthropic.to }
    if let chat { endpoints.chat = chat.to }
    if let responses { endpoints.responses = responses.to }
    if let gemini { endpoints.gemini = gemini.to }
    return endpoints
  }

  // MARK: What the user does

  public mutating func setName(_ text: String, on provider: HostModelProvider) {
    name = .to(text, after: name, live: provider.name)
  }

  public mutating func setAuth(_ kind: ProviderAuthKind, on provider: HostModelProvider) {
    auth = .to(kind, after: auth, live: provider.authKind)
  }

  /// Only the addresses that differ from the ones shown count as changed.
  public mutating func setEndpoints(_ next: ProviderEndpoints, on provider: HostModelProvider) {
    let shown = endpoints(of: provider)
    let live = provider.endpoints
    if next.anthropic != shown.anthropic { anthropic = .to(next.anthropic, after: anthropic, live: live.anthropic) }
    if next.chat != shown.chat { chat = .to(next.chat, after: chat, live: live.chat) }
    if next.responses != shown.responses { responses = .to(next.responses, after: responses, live: live.responses) }
    if next.gemini != shown.gemini { gemini = .to(next.gemini, after: gemini, live: live.gemini) }
  }

  // MARK: What Save sends

  /// Only the fields the user changed, and only where that differs from what the provider has now;
  /// nil when there is nothing to send.
  public func patch(for provider: HostModelProvider) -> ProviderUpdatePatch? {
    var patch = ProviderUpdatePatch()
    if let name {
      let to = name.to.trimmingCharacters(in: .whitespacesAndNewlines)
      if !to.isEmpty, to != name.from, to != provider.name { patch.name = to }
    }
    let endpoints = endpoints(of: provider)
    if endpoints != provider.endpoints { patch.endpoints = endpoints }
    if let auth, auth.to != provider.authKind { patch.authKind = auth.to }
    return patch == ProviderUpdatePatch() ? nil : patch
  }
}
