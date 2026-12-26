/// How a server or skill a workflow uses stands on its computer. "Not installed" is said only of
/// what was read and does not have it.
public enum WorkflowUse: Hashable, Sendable {
  case loading, offline, unread
  case notInstalled, off, ready, notSignedIn
  /// Kept and on, but whether it is signed in could not be read.
  case signInUnread

  /// `kept` is nil until a read succeeds, `connections` likewise; `failed` says the last read of
  /// either did not.
  public static func server(
    _ server: MarketServer?, kept: MarketSettings?, connections: [String: MarketConnection]?, connected: Bool,
    failed: Bool
  ) -> WorkflowUse {
    guard kept != nil else { return missing(connected: connected, failed: failed) }
    guard let server else { return .notInstalled }
    if !server.on { return .off }
    guard server.spec.oauthFlow != nil else { return .ready }
    guard let connections else { return .signInUnread }
    if case .connected? = connections[server.id] { return .ready }
    return .notSignedIn
  }

  public static func skill(_ name: String, kept: MarketSettings?, connected: Bool, failed: Bool) -> WorkflowUse {
    guard let kept else { return missing(connected: connected, failed: failed) }
    return kept.skills.contains { $0.name == name || $0.id == name } ? .ready : .notInstalled
  }

  private static func missing(connected: Bool, failed: Bool) -> WorkflowUse {
    !connected ? .offline : failed ? .unread : .loading
  }
}
