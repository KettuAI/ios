import Foundation

/// What the user changed on a Bot's Identity page. It holds the changes, not a copy of the Bot, so
/// a field they left alone shows and keeps what the computer has now.
public struct BotIdentityEdit: Equatable, Sendable {
  /// A field the user changed, with what it was then: changing it back is no change.
  private struct Change: Equatable, Sendable {
    var from: String
    var to: String
  }

  private var name: Change?
  private var handle: Change?
  private var summary: Change?

  public init() {}

  // MARK: What the page shows

  public func name(of bot: BotView) -> String { Self.kept(name, live: bot.name)?.to ?? bot.name }
  public func handle(of bot: BotView) -> String { Self.kept(handle, live: bot.handle)?.to ?? bot.handle }
  public func summary(of bot: BotView) -> String {
    Self.kept(summary, live: bot.description)?.to ?? bot.description
  }

  // MARK: What the user does

  public mutating func setName(_ text: String, on bot: BotView) {
    name = Self.change(name, to: text, live: bot.name)
  }

  public mutating func setHandle(_ text: String, on bot: BotView) {
    handle = Self.change(handle, to: text, live: bot.handle)
  }

  public mutating func setSummary(_ text: String, on bot: BotView) {
    summary = Self.change(summary, to: text, live: bot.description)
  }

  // MARK: What Save sends

  /// Only the fields the user changed, and only where that differs from what the Bot has now.
  /// Nil when there is nothing to send, or the name has been emptied.
  public func changes(for bot: BotView) -> BotChanges? {
    guard !Self.trimmed(name(of: bot)).isEmpty else { return nil }
    let changes = BotChanges(
      name: Self.send(name, live: bot.name),
      handle: Self.send(handle, live: bot.handle)?.lowercased(),
      description: Self.send(summary, live: bot.description))
    return changes == BotChanges() ? nil : changes
  }

  /// `sent` has been saved, so those fields follow the computer again. What was typed while it was
  /// on its way stays.
  public mutating func saved(_ sent: BotIdentityEdit) {
    name = Self.settled(name, sent: sent.name)
    handle = Self.settled(handle, sent: sent.handle)
    summary = Self.settled(summary, sent: sent.summary)
  }

  private static func change(_ old: Change?, to text: String, live: String) -> Change? {
    let from = kept(old, live: live)?.from ?? live
    return text == from ? nil : Change(from: from, to: text)
  }

  /// The change, unless it only adds spaces and the computer has changed the field since.
  private static func kept(_ change: Change?, live: String) -> Change? {
    guard let change else { return nil }
    return trimmed(change.to) == trimmed(change.from) && change.from != live ? nil : change
  }

  private static func send(_ change: Change?, live: String) -> String? {
    guard let change else { return nil }
    let to = trimmed(change.to)
    return to == trimmed(change.from) || to == live ? nil : to
  }

  private static func settled(_ now: Change?, sent: Change?) -> Change? {
    guard let sent else { return now }
    return now == sent ? nil : Change(from: sent.to, to: now?.to ?? sent.from)
  }

  private static func trimmed(_ text: String) -> String {
    text.trimmingCharacters(in: .whitespacesAndNewlines)
  }
}
