import Foundation

/// Holds a request's answers back for a moment when a page moved to it by itself, because the one
/// it showed was handled elsewhere: a tap meant for that one must not answer this one.
///
/// A page holds the answers while `holds` says so, waits `length` and then calls `settle`. What was
/// tapped meanwhile is gone.
public struct AnswerPause: Equatable, Sendable {
  public static let length: Duration = .milliseconds(600)

  /// The request the user last had time to look at, or nil when none was shown.
  public private(set) var settled: String?

  public init() {}

  /// Whether the answers of the request shown wait. `chosen` is the one the user last turned to, and
  /// `answeredHere` whether the settled one went because it was answered on this page.
  public func holds(_ shown: String?, chosen: String? = nil, answeredHere: (String) -> Bool = { _ in false }) -> Bool {
    guard let shown, let settled, shown != settled, shown != chosen else { return false }
    return !answeredHere(settled)
  }

  /// The user has had time to see that this one is shown, or turned to it.
  public mutating func settle(_ shown: String?) { settled = shown }
}

/// The requests answered on this device a moment ago. One counts for a short time only, since an
/// answer can fail, and the request may then be handled elsewhere much later.
public struct OwnAnswers: Equatable, Sendable {
  static let window: TimeInterval = 5
  private var times: [String: TimeInterval] = [:]

  public init() {}

  public mutating func note(_ id: String, at now: TimeInterval) {
    times = times.filter { now - $0.value <= Self.window }
    times[id] = now
  }

  /// The answer did not go.
  public mutating func forget(_ id: String) { times[id] = nil }

  public func has(_ id: String, at now: TimeInterval) -> Bool {
    times[id].map { now >= $0 && now - $0 <= Self.window } ?? false
  }
}
