import Foundation

/// Identifies the specific Bot chat targeted by an empty-chat first-message send or local session fallback.
public struct BotFirstMessageTarget: Equatable, Hashable, Sendable {
  public let hostId: String
  public let botId: String
  public let chatId: String

  public init(hostId: String, botId: String, chatId: String) {
    self.hostId = hostId
    self.botId = botId
    self.chatId = chatId
  }
}

/// Identifies the Bot targeted by an in-flight `bots.newChat` request.
public struct BotNewChatTarget: Equatable, Hashable, Sendable {
  public let hostId: String
  public let botId: String

  public init(hostId: String, botId: String) {
    self.hostId = hostId
    self.botId = botId
  }
}

/// Monotonic token binding an in-flight first-message send to its originating chat target and generation.
public struct BotFirstMessageToken: Equatable, Hashable, Sendable {
  public let generation: Int
  public let target: BotFirstMessageTarget

  public init(generation: Int, target: BotFirstMessageTarget) {
    self.generation = generation
    self.target = target
  }
}

/// Monotonic token binding an in-flight `bots.newChat` request to its originating Bot target and generation.
public struct BotNewChatToken: Equatable, Hashable, Sendable {
  public let generation: Int
  public let target: BotNewChatTarget

  public init(generation: Int, target: BotNewChatTarget) {
    self.generation = generation
    self.target = target
  }
}

/// Guards empty Bot chat first-message sends and `bots.newChat` transitions with `(hostId, botId, chatId)`
/// identity checks and monotonic generations so late responses from switched-away or superseded requests
/// never pollute another empty chat's session, draft, error banner, or sending indicator.
public struct BotFirstMessageState: Equatable, Sendable {
  private struct ScopedValue: Equatable, Sendable {
    let target: BotFirstMessageTarget
    let value: String
  }

  /// Active chat target currently displayed by the view.
  public private(set) var currentTarget: BotFirstMessageTarget
  /// Monotonic counter incremented on every context switch and every new first-message send.
  public private(set) var sendGeneration = 0
  /// Monotonic counter incremented on every `bots.newChat` start and context switch.
  public private(set) var newChatGeneration = 0
  /// Currently active first-message request, if any.
  public private(set) var inFlightSend: BotFirstMessageToken?
  /// Currently active `bots.newChat` request, if any.
  public private(set) var inFlightNewChat: BotNewChatToken?

  private var activeSession: ScopedValue?
  private var lastError: ScopedValue?

  public init(target: BotFirstMessageTarget) {
    self.currentTarget = target
  }

  /// Whether a first-message send is currently in flight for `target`.
  public func isSending(for target: BotFirstMessageTarget) -> Bool {
    inFlightSend?.target == target
  }

  /// Whether a `bots.newChat` request is currently in flight for `target`.
  public func isCreatingChat(for target: BotNewChatTarget) -> Bool {
    inFlightNewChat?.target == target
  }

  /// Local fallback `sessionId` recorded after a current first-message send succeeded for `target`.
  public func activeSessionId(for target: BotFirstMessageTarget) -> String? {
    guard let activeSession, activeSession.target == target else { return nil }
    return activeSession.value
  }

  /// Current send error scoped to `target`.
  public func sendError(for target: BotFirstMessageTarget) -> String? {
    guard let lastError, lastError.target == target else { return nil }
    return lastError.value
  }

  /// Resolves the session to display for `target`, falling back to the target-scoped local session ID
  /// only when neither the chat snapshot nor the default main session already supplies one.
  public func resolvedSessionId(
    chatSessionId: String?,
    isDefaultChat: Bool,
    mainSessionId: String?,
    for target: BotFirstMessageTarget
  ) -> String? {
    if let sid = chatSessionId, !sid.isEmpty { return sid }
    if isDefaultChat, let mainId = mainSessionId, !mainId.isEmpty { return mainId }
    return activeSessionId(for: target)
  }

  /// Explicit navigation/switch to `target` (chat switcher, new chat, column sheet, or route change).
  /// Always advances generations and invalidates any in-flight first-message send and `bots.newChat`
  /// request, even when `target` has the same chat ID (e.g. `bots.newChat` reusing an empty slot or
  /// switching away and back).
  public mutating func switchTarget(to target: BotFirstMessageTarget) {
    currentTarget = target
    sendGeneration += 1
    newChatGeneration += 1
    inFlightSend = nil
    inFlightNewChat = nil
    activeSession = nil
    lastError = nil
  }

  /// Passively reconciles `currentTarget` when the resolved chat changes outside an explicit switch
  /// (for example, the active chat was deleted remotely and fell back to the bot's default chat).
  /// No-ops when `target` already matches `currentTarget`.
  public mutating func syncTarget(to target: BotFirstMessageTarget) {
    guard target != currentTarget else { return }
    let botChanged = target.hostId != currentTarget.hostId || target.botId != currentTarget.botId
    currentTarget = target
    sendGeneration += 1
    inFlightSend = nil
    activeSession = nil
    lastError = nil
    if botChanged {
      newChatGeneration += 1
      inFlightNewChat = nil
    }
  }

  /// Starts a first-message send for `target`, returning its monotonic token.
  /// Returns `nil` if a send is already in flight for the same `target`.
  public mutating func beginSend(for target: BotFirstMessageTarget) -> BotFirstMessageToken? {
    if inFlightSend?.target == target {
      return nil
    }
    currentTarget = target
    sendGeneration += 1
    let token = BotFirstMessageToken(generation: sendGeneration, target: target)
    inFlightSend = token
    // Sending in this chat supersedes any earlier pending new-chat jump.
    if inFlightNewChat != nil {
      newChatGeneration += 1
      inFlightNewChat = nil
    }
    activeSession = nil
    lastError = nil
    return token
  }

  /// Applies a successful first-message response if `token` still matches both the active request
  /// generation and the currently displayed chat target.
  @discardableResult
  public mutating func completeSend(_ token: BotFirstMessageToken, sessionId: String) -> Bool {
    guard inFlightSend == token, currentTarget == token.target else {
      return false
    }
    inFlightSend = nil
    lastError = nil
    activeSession = sessionId.isEmpty ? nil : ScopedValue(target: token.target, value: sessionId)
    return true
  }

  /// Applies a failed first-message response if `token` still matches both the active request
  /// generation and the currently displayed chat target.
  @discardableResult
  public mutating func failSend(_ token: BotFirstMessageToken, message: String?) -> Bool {
    guard inFlightSend == token, currentTarget == token.target else {
      return false
    }
    inFlightSend = nil
    if let message, !message.isEmpty {
      lastError = ScopedValue(target: token.target, value: message)
    } else {
      lastError = nil
    }
    return true
  }

  /// Starts a `bots.newChat` request for `target`, returning its monotonic token.
  /// Returns `nil` if a `bots.newChat` request is already in flight for the same `target`.
  public mutating func beginNewChat(for target: BotNewChatTarget) -> BotNewChatToken? {
    if inFlightNewChat?.target == target {
      return nil
    }
    newChatGeneration += 1
    let token = BotNewChatToken(generation: newChatGeneration, target: target)
    inFlightNewChat = token
    return token
  }

  /// Validates and consumes a successful `bots.newChat` response if `token` is still current
  /// for the active `(hostId, botId)` and was not invalidated by a subsequent chat/bot/host switch
  /// or a new send.
  @discardableResult
  public mutating func completeNewChat(_ token: BotNewChatToken) -> Bool {
    guard
      inFlightNewChat == token,
      currentTarget.hostId == token.target.hostId,
      currentTarget.botId == token.target.botId
    else {
      return false
    }
    inFlightNewChat = nil
    return true
  }

  /// Validates and consumes a failed `bots.newChat` response if `token` is still current.
  @discardableResult
  public mutating func failNewChat(_ token: BotNewChatToken) -> Bool {
    guard
      inFlightNewChat == token,
      currentTarget.hostId == token.target.hostId,
      currentTarget.botId == token.target.botId
    else {
      return false
    }
    inFlightNewChat = nil
    return true
  }
}
