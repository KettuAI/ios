import Foundation

/// A snapshot of unsent GenUI card state ready to be persisted by the host.
public struct GenUiSaveTicket: Equatable, Sendable {
  public let epoch: Int
  public let generation: Int
  public let state: GenUiState

  public init(epoch: Int, generation: Int, state: GenUiState) {
    self.epoch = epoch
    self.generation = generation
    self.state = state
  }
}

/// Result of reconciling an incoming remote `entry.state` / `entry.status` update.
public struct GenUiRemoteSyncResult: Equatable, Sendable {
  /// The merged draft state to display when the visible draft should change; `nil` when a stale
  /// echo was absorbed or the draft already matches.
  public let draft: GenUiState?
  /// True when a local dirty value survived the remote update and needs a follow-up debounced save.
  public let needsResave: Bool

  public init(draft: GenUiState?, needsResave: Bool) {
    self.draft = draft
    self.needsResave = needsResave
  }
}

/// Coordinates debounced GenUI card state saves and reconciles incoming remote `entry.state`
/// updates so stale save echoes never clobber newer local edits, while genuine agent `patchState`
/// updates still apply and terminal actions (`submit` / `dismiss`) suppress trailing saves.
///
/// Mirrors the desktop `genui-state-saver.ts` design without timers or I/O so scheduling and
/// reconciliation stay deterministic and unit-testable.
@MainActor
public final class GenUiStateCoordinator {
  public static let maxTrackedCards = 64
  public static let maxUnackedSaves = 32
  public static let debounceMilliseconds = 400

  private struct PendingSave {
    var generation: Int
    var state: GenUiState
  }

  private struct UnackedSave {
    let generation: Int
    let state: GenUiState
  }

  private struct CardRecord {
    var draftState: GenUiState
    var lastRemoteState: GenUiState
    var status: GenUiStatus
    var localGeneration: Int
    var lastSucceededGeneration: Int
    var dirtyKeys: Set<String>
    var pendingSave: PendingSave?
    var unackedSaves: [UnackedSave]
    var inFlightCount: Int
    var inTerminalAction: Bool
    var terminalSettled: Bool
    var epoch: Int
    var attachedCount: Int
  }

  private var cards: [String: CardRecord] = [:]
  private var insertionOrder: [String] = []

  public init() {}

  private static func isTerminal(_ status: GenUiStatus) -> Bool {
    status == .submitted || status == .dismissed
  }

  private func evictIdleCardsIfNeeded() {
    guard cards.count >= Self.maxTrackedCards else { return }
    insertionOrder.removeAll { key in
      guard cards.count >= Self.maxTrackedCards, let card = cards[key] else { return false }
      if card.attachedCount == 0 && card.pendingSave == nil && card.inFlightCount == 0 {
        cards.removeValue(forKey: key)
        return true
      }
      return false
    }
  }

  private func diffDirtyKeys(from prev: GenUiState, to next: GenUiState, into target: inout Set<String>) {
    for key in prev.keys where prev[key] != next[key] {
      target.insert(key)
    }
    for key in next.keys where prev[key] != next[key] {
      target.insert(key)
    }
  }

  /// Opens or reconnects a card record, preserving any pending or in-flight local draft across
  /// immediate remounts while reconciling newer remote state when already tracked.
  @discardableResult
  public func open(key: String, initialState: GenUiState, status: GenUiStatus) -> GenUiState {
    if cards[key] != nil {
      _ = syncRemote(key: key, state: initialState, status: status)
      return cards[key]?.draftState ?? initialState
    }
    evictIdleCardsIfNeeded()
    let record = CardRecord(
      draftState: initialState,
      lastRemoteState: initialState,
      status: status,
      localGeneration: 0,
      lastSucceededGeneration: 0,
      dirtyKeys: [],
      pendingSave: nil,
      unackedSaves: [],
      inFlightCount: 0,
      inTerminalAction: false,
      terminalSettled: Self.isTerminal(status),
      epoch: 0,
      attachedCount: 0
    )
    cards[key] = record
    insertionOrder.append(key)
    return initialState
  }

  /// Marks a card view instance as mounted so remounts and evictions coordinate cleanly.
  public func attach(key: String) {
    guard var card = cards[key] else { return }
    card.attachedCount += 1
    cards[key] = card
  }

  /// Detaches a card view instance and returns whether a pending save should be flushed now
  /// (when the last mounted instance disappears).
  public func detach(key: String) -> Bool {
    guard var card = cards[key] else { return false }
    card.attachedCount = max(0, card.attachedCount - 1)
    cards[key] = card
    return card.attachedCount == 0 && card.pendingSave != nil && !card.inTerminalAction && !card.terminalSettled
      && !Self.isTerminal(card.status)
  }

  public func currentDraft(key: String) -> GenUiState? {
    cards[key]?.draftState
  }

  public func hasPendingSave(key: String) -> Bool {
    guard let card = cards[key] else { return false }
    return card.pendingSave != nil && !card.inTerminalAction && !card.terminalSettled
      && !Self.isTerminal(card.status)
  }

  public func hasPendingOrInFlight(key: String) -> Bool {
    guard let card = cards[key] else { return false }
    return card.pendingSave != nil || card.inFlightCount > 0
  }

  /// Applies a single-field user edit. Returns the new draft state when changed and editable, or `nil`.
  public func editField(key: String, field: String, value: GenUiValue) -> GenUiState? {
    guard let card = cards[key] else { return nil }
    var next = card.draftState
    next[field] = value
    return commitLocalEdit(key: key, nextState: next, changedKeys: [field])
  }

  /// Applies a partial state patch (e.g., from an inline HTML card).
  public func patchState(key: String, patch: GenUiState) -> GenUiState? {
    guard let card = cards[key], !patch.isEmpty else { return nil }
    var next = card.draftState
    for (field, value) in patch {
      next[field] = value
    }
    return commitLocalEdit(key: key, nextState: next, changedKeys: Array(patch.keys))
  }

  /// Replaces the full draft state (e.g., Reset).
  public func replaceState(key: String, nextState: GenUiState) -> GenUiState? {
    commitLocalEdit(key: key, nextState: nextState, changedKeys: nil)
  }

  private func commitLocalEdit(key: String, nextState: GenUiState, changedKeys: [String]?) -> GenUiState? {
    guard var card = cards[key] else { return nil }
    if card.inTerminalAction || card.terminalSettled || Self.isTerminal(card.status) {
      return nil
    }
    if nextState == card.draftState { return nil }
    if let changedKeys {
      for field in changedKeys { card.dirtyKeys.insert(field) }
    } else {
      diffDirtyKeys(from: card.draftState, to: nextState, into: &card.dirtyKeys)
    }
    card.localGeneration += 1
    card.draftState = nextState
    card.pendingSave = PendingSave(generation: card.localGeneration, state: nextState)
    cards[key] = card
    return nextState
  }

  /// Consumes the pending debounced save, recording it as in-flight and unacknowledged so its echo
  /// can be distinguished from genuine agent updates.
  public func takePendingSave(key: String) -> GenUiSaveTicket? {
    guard var card = cards[key] else { return nil }
    if card.inTerminalAction || card.terminalSettled || Self.isTerminal(card.status) {
      card.pendingSave = nil
      cards[key] = card
      return nil
    }
    guard let pending = card.pendingSave else { return nil }
    card.pendingSave = nil
    card.inFlightCount += 1
    card.unackedSaves.append(UnackedSave(generation: pending.generation, state: pending.state))
    if card.unackedSaves.count > Self.maxUnackedSaves {
      card.unackedSaves.removeFirst(card.unackedSaves.count - Self.maxUnackedSaves)
    }
    let ticket = GenUiSaveTicket(epoch: card.epoch, generation: pending.generation, state: pending.state)
    cards[key] = card
    return ticket
  }

  /// Whether a previously taken save ticket is still allowed to be transmitted.
  public func shouldSend(key: String, ticket: GenUiSaveTicket) -> Bool {
    guard let card = cards[key] else { return false }
    return ticket.epoch == card.epoch && !card.inTerminalAction && !card.terminalSettled
      && !Self.isTerminal(card.status)
  }

  /// Records completion of an in-flight save request. Failed saves drop their unacked snapshot so
  /// no phantom echo is ever absorbed, and what they carried waits again for the next save.
  public func finishSave(key: String, ticket: GenUiSaveTicket, succeeded: Bool) {
    guard var card = cards[key] else { return }
    card.inFlightCount = max(0, card.inFlightCount - 1)
    if !succeeded {
      card.unackedSaves.removeAll { $0.generation == ticket.generation }
      if ticket.epoch == card.epoch, ticket.generation == card.localGeneration, card.pendingSave == nil,
        !card.dirtyKeys.isEmpty, !card.inTerminalAction, !card.terminalSettled, !Self.isTerminal(card.status)
      {
        card.pendingSave = PendingSave(generation: card.localGeneration, state: card.draftState)
      }
    } else {
      card.lastSucceededGeneration = max(card.lastSucceededGeneration, ticket.generation)
      if card.inFlightCount == 0 && card.dirtyKeys.isEmpty {
        card.unackedSaves.removeAll()
      }
    }
    cards[key] = card
  }

  /// Reconciles an incoming remote `entry.state` and `entry.status` update from the thread store.
  public func syncRemote(key: String, state remoteState: GenUiState, status: GenUiStatus) -> GenUiRemoteSyncResult {
    guard var card = cards[key] else {
      let draft = open(key: key, initialState: remoteState, status: status)
      return GenUiRemoteSyncResult(draft: draft, needsResave: false)
    }

    let prevStatus = card.status
    card.status = status
    if Self.isTerminal(status) {
      card.terminalSettled = true
      card.epoch += 1
      card.pendingSave = nil
      card.dirtyKeys.removeAll()
      card.unackedSaves.removeAll()
    } else if Self.isTerminal(prevStatus) {
      card.terminalSettled = false
    }

    let prevRemote = card.lastRemoteState
    let prevDraft = card.draftState
    card.lastRemoteState = remoteState

    if Self.isTerminal(status) {
      card.draftState = remoteState
      cards[key] = card
      return GenUiRemoteSyncResult(draft: remoteState == prevDraft ? nil : remoteState, needsResave: false)
    }

    // No remote state change; absorb silently.
    if remoteState == prevRemote {
      cards[key] = card
      return GenUiRemoteSyncResult(draft: nil, needsResave: false)
    }

    // Remote state arrived while local edits are clean: accept directly.
    if card.dirtyKeys.isEmpty && card.pendingSave == nil && card.inFlightCount == 0 && card.unackedSaves.isEmpty {
      card.draftState = remoteState
      cards[key] = card
      return GenUiRemoteSyncResult(draft: remoteState == prevDraft ? nil : remoteState, needsResave: false)
    }

    // Merge key by key: keep local dirty keys whose remote value merely repeats the previous
    // baseline or an earlier unacked local save, while accepting genuinely new agent updates.
    var merged = remoteState
    var preservedLocalKey = false
    for field in Array(card.dirtyKeys) {
      let remoteValue = remoteState[field]
      let sameAsPrevRemote = remoteValue == prevRemote[field]
      let sameAsOwnSave = card.unackedSaves.contains { $0.state[field] == remoteValue }
      if sameAsPrevRemote || sameAsOwnSave {
        if let localValue = card.draftState[field] {
          merged[field] = localValue
        } else {
          merged.removeValue(forKey: field)
        }
        if merged[field] != remoteValue {
          preservedLocalKey = true
        } else {
          card.dirtyKeys.remove(field)
        }
      } else {
        card.dirtyKeys.remove(field)
      }
    }

    card.draftState = merged
    var needsResave = false
    if card.pendingSave != nil {
      card.pendingSave = PendingSave(generation: card.pendingSave!.generation, state: merged)
    } else if preservedLocalKey && !card.inTerminalAction && !card.terminalSettled {
      card.localGeneration += 1
      card.pendingSave = PendingSave(generation: card.localGeneration, state: merged)
      needsResave = true
    } else if card.inFlightCount == 0 && card.dirtyKeys.isEmpty {
      card.unackedSaves.removeAll()
    }

    cards[key] = card
    return GenUiRemoteSyncResult(draft: merged == prevDraft ? nil : merged, needsResave: needsResave)
  }

  /// Cancels any pending save and blocks trailing flushes while `submit` or `dismiss` is in flight.
  public func beginTerminalAction(key: String) {
    guard var card = cards[key] else { return }
    card.epoch += 1
    card.pendingSave = nil
    card.inTerminalAction = true
    cards[key] = card
  }

  /// Completes a `submit` or `dismiss` attempt; locks out trailing saves permanently on success,
  /// or restores a pending save if unsaved edits remain after failure. Returns `true` when the
  /// caller should re-arm the debounced save timer.
  @discardableResult
  public func endTerminalAction(key: String, succeeded: Bool) -> Bool {
    guard var card = cards[key] else { return false }
    card.inTerminalAction = false
    if succeeded {
      card.terminalSettled = true
      card.epoch += 1
      card.pendingSave = nil
      card.dirtyKeys.removeAll()
      card.unackedSaves.removeAll()
      cards[key] = card
      return false
    }
    let needsResave =
      !card.terminalSettled
      && !Self.isTerminal(card.status)
      && card.pendingSave == nil
      && !card.dirtyKeys.isEmpty
      && card.localGeneration > card.lastSucceededGeneration
    if needsResave {
      card.localGeneration += 1
      card.pendingSave = PendingSave(generation: card.localGeneration, state: card.draftState)
    }
    cards[key] = card
    return needsResave
  }
}
