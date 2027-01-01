import Testing

@testable import KettuKit

@Suite @MainActor struct GenUiStateCoordinatorTests {
  @Test func flushesPendingEditOnLastDetachAndPreservesDraftOnRemount() throws {
    let coordinator = GenUiStateCoordinator()
    let key = "g:1"
    coordinator.open(key: key, initialState: ["text": .string("")], status: .active)
    coordinator.attach(key: key)

    let edited = coordinator.editField(key: key, field: "text", value: .string("hello"))
    #expect(edited == ["text": .string("hello")])
    #expect(coordinator.detach(key: key) == true)

    let ticket = try #require(coordinator.takePendingSave(key: key))
    #expect(ticket.state == ["text": .string("hello")])
    #expect(coordinator.hasPendingOrInFlight(key: key) == true)

    // Remounting while the save is still in flight keeps the local draft instead of reverting.
    let reopened = coordinator.open(key: key, initialState: ["text": .string("")], status: .active)
    #expect(reopened == ["text": .string("hello")])
    coordinator.finishSave(key: key, ticket: ticket, succeeded: true)
    #expect(coordinator.hasPendingOrInFlight(key: key) == false)
  }

  @Test func absorbsStaleEchoWithoutClobberingNewerEdit() throws {
    let coordinator = GenUiStateCoordinator()
    let key = "g:2"
    coordinator.open(key: key, initialState: ["text": .string("")], status: .active)

    // User types "A", save fires, then user types "AB" before "A" echoes back.
    _ = coordinator.editField(key: key, field: "text", value: .string("A"))
    let firstTicket = try #require(coordinator.takePendingSave(key: key))
    _ = coordinator.editField(key: key, field: "text", value: .string("AB"))

    let synced = coordinator.syncRemote(key: key, state: ["text": .string("A")], status: .active)
    #expect(synced.draft == nil)
    #expect(coordinator.currentDraft(key: key) == ["text": .string("AB")])

    coordinator.finishSave(key: key, ticket: firstTicket, succeeded: true)
    let secondTicket = try #require(coordinator.takePendingSave(key: key))
    #expect(secondTicket.state == ["text": .string("AB")])
  }

  @Test func appliesGenuineAgentPatchStateWhilePreservingDirtyUserField() throws {
    let coordinator = GenUiStateCoordinator()
    let key = "g:3"
    coordinator.open(key: key, initialState: ["a": .string("1"), "b": .string("2")], status: .active)

    _ = coordinator.editField(key: key, field: "a", value: .string("1x"))
    let firstTicket = try #require(coordinator.takePendingSave(key: key))
    _ = coordinator.editField(key: key, field: "a", value: .string("1xy"))

    // Agent patches "b" while echoing the earlier save for "a".
    let synced = coordinator.syncRemote(
      key: key, state: ["a": .string("1x"), "b": .string("agent")], status: .active)
    #expect(synced.draft == ["a": .string("1xy"), "b": .string("agent")])
    let nextPending = try #require(coordinator.takePendingSave(key: key))
    #expect(nextPending.state == ["a": .string("1xy"), "b": .string("agent")])
    coordinator.finishSave(key: key, ticket: firstTicket, succeeded: true)
    coordinator.finishSave(key: key, ticket: nextPending, succeeded: true)

    // Genuine agent change to "a" itself updates the draft and clears dirty state.
    let agentOverride = coordinator.syncRemote(
      key: key, state: ["a": .string("from-agent"), "b": .string("agent")], status: .active)
    #expect(agentOverride.draft == ["a": .string("from-agent"), "b": .string("agent")])
    #expect(coordinator.hasPendingOrInFlight(key: key) == false)
  }

  @Test func terminalActionCancelsPendingAndSuppressesTrailingSave() throws {
    let coordinator = GenUiStateCoordinator()
    let key = "g:4"
    coordinator.open(key: key, initialState: ["count": .number(1)], status: .waiting)

    _ = coordinator.editField(key: key, field: "count", value: .number(2))
    let staleTicket = try #require(coordinator.takePendingSave(key: key))
    _ = coordinator.editField(key: key, field: "count", value: .number(3))

    coordinator.beginTerminalAction(key: key)
    #expect(coordinator.shouldSend(key: key, ticket: staleTicket) == false)
    #expect(coordinator.takePendingSave(key: key) == nil)
    #expect(coordinator.editField(key: key, field: "count", value: .number(4)) == nil)

    coordinator.endTerminalAction(key: key, succeeded: true)
    #expect(coordinator.detach(key: key) == false)
    #expect(coordinator.takePendingSave(key: key) == nil)
    #expect(coordinator.editField(key: key, field: "count", value: .number(5)) == nil)
  }

  @Test func failedTerminalActionReopensEditingAndFailedSaveDropsUnackedEcho() throws {
    let coordinator = GenUiStateCoordinator()
    let key = "g:5"
    coordinator.open(key: key, initialState: ["text": .string("start")], status: .waiting)

    _ = coordinator.editField(key: key, field: "text", value: .string("local"))
    let ticket = try #require(coordinator.takePendingSave(key: key))
    coordinator.finishSave(key: key, ticket: ticket, succeeded: false)

    // Since the save failed, a later remote update with "local" is treated as external.
    coordinator.beginTerminalAction(key: key)
    coordinator.endTerminalAction(key: key, succeeded: false)
    let afterFail = coordinator.editField(key: key, field: "text", value: .string("retry"))
    #expect(afterFail == ["text": .string("retry")])
  }

  @Test func failedSaveWaitsAgainUnlessANewerEditDoes() throws {
    let coordinator = GenUiStateCoordinator()
    let key = "g:retry"
    coordinator.open(key: key, initialState: ["a": .string("0")], status: .active)
    _ = coordinator.editField(key: key, field: "a", value: .string("1"))
    let first = try #require(coordinator.takePendingSave(key: key))
    #expect(!coordinator.hasPendingSave(key: key))
    coordinator.finishSave(key: key, ticket: first, succeeded: false)
    let again = try #require(coordinator.takePendingSave(key: key))
    #expect(again.state == ["a": .string("1")])

    _ = coordinator.editField(key: key, field: "a", value: .string("2"))
    coordinator.finishSave(key: key, ticket: again, succeeded: false)
    #expect(try #require(coordinator.takePendingSave(key: key)).state == ["a": .string("2")])
    #expect(!coordinator.hasPendingSave(key: key))
  }

  @Test func remoteResaveTriggersWhenDirtyFieldHadNoPendingTimer() throws {
    let coordinator = GenUiStateCoordinator()
    let key = "g:6"
    coordinator.open(key: key, initialState: ["a": .string("1"), "b": .string("2")], status: .active)

    _ = coordinator.editField(key: key, field: "a", value: .string("1x"))
    let ticket = try #require(coordinator.takePendingSave(key: key))

    // Agent patches "b" before "a" finishes saving, while no debounce timer is currently pending.
    let synced = coordinator.syncRemote(
      key: key, state: ["a": .string("1"), "b": .string("2y")], status: .active)
    #expect(synced.draft == ["a": .string("1x"), "b": .string("2y")])
    #expect(synced.needsResave == true)
    let resave = try #require(coordinator.takePendingSave(key: key))
    #expect(resave.state == ["a": .string("1x"), "b": .string("2y")])
    coordinator.finishSave(key: key, ticket: ticket, succeeded: true)
    coordinator.finishSave(key: key, ticket: resave, succeeded: true)
  }

  @Test func readOnlyDraftLookupDoesNotMutateOrCreateRecord() {
    let coordinator = GenUiStateCoordinator()
    let key = "g:7"
    #expect(coordinator.currentDraft(key: key) == nil)
    #expect(coordinator.hasPendingSave(key: key) == false)

    coordinator.open(key: key, initialState: ["count": .number(1)], status: .active)
    _ = coordinator.editField(key: key, field: "count", value: .number(2))
    #expect(coordinator.currentDraft(key: key) == ["count": .number(2)])
    #expect(coordinator.hasPendingSave(key: key) == true)

    // Simulates SwiftUI re-running init with a newer entry.state before onChange runs.
    #expect(coordinator.currentDraft(key: key) == ["count": .number(2)])
    let synced = coordinator.syncRemote(key: key, state: ["count": .number(9)], status: .active)
    #expect(synced.draft == ["count": .number(9)])
    #expect(coordinator.currentDraft(key: key) == ["count": .number(9)])
  }

  @Test func secondViewSeesCoordinatedDraftAfterFirstViewReconciles() {
    let coordinator = GenUiStateCoordinator()
    let key = "g:8"
    coordinator.open(key: key, initialState: ["a": .string("1"), "b": .string("2")], status: .active)
    coordinator.attach(key: key)
    coordinator.attach(key: key)

    // First view reconciles agent patchState; second view sees nil delta but reads currentDraft.
    let first = coordinator.syncRemote(key: key, state: ["a": .string("1"), "b": .string("agent")], status: .active)
    #expect(first.draft == ["a": .string("1"), "b": .string("agent")])
    let second = coordinator.syncRemote(key: key, state: ["a": .string("1"), "b": .string("agent")], status: .active)
    #expect(second.draft == nil)
    #expect(coordinator.currentDraft(key: key) == ["a": .string("1"), "b": .string("agent")])

    // Detaching only the first view keeps the card mounted without forcing a premature flush.
    _ = coordinator.editField(key: key, field: "a", value: .string("edited"))
    #expect(coordinator.detach(key: key) == false)
    #expect(coordinator.detach(key: key) == true)
  }

  @Test func failedTerminalActionRestoresPendingSaveForUnsavedEdits() throws {
    let coordinator = GenUiStateCoordinator()
    let key = "g:9"
    coordinator.open(key: key, initialState: ["text": .string("start")], status: .waiting)

    _ = coordinator.editField(key: key, field: "text", value: .string("unsaved"))
    #expect(coordinator.hasPendingSave(key: key) == true)

    coordinator.beginTerminalAction(key: key)
    #expect(coordinator.hasPendingSave(key: key) == false)

    let needsResave = coordinator.endTerminalAction(key: key, succeeded: false)
    #expect(needsResave == true)
    #expect(coordinator.hasPendingSave(key: key) == true)

    let ticket = try #require(coordinator.takePendingSave(key: key))
    #expect(ticket.state == ["text": .string("unsaved")])
    coordinator.finishSave(key: key, ticket: ticket, succeeded: true)

    // Once the latest generation succeeded, a failed submit does not re-queue a redundant save.
    coordinator.beginTerminalAction(key: key)
    #expect(coordinator.endTerminalAction(key: key, succeeded: false) == false)
    #expect(coordinator.hasPendingSave(key: key) == false)
  }

  @Test func failedSaveTicketInvalidatedByTerminalActionResavesAfterFailure() throws {
    let coordinator = GenUiStateCoordinator()
    let key = "g:10"
    coordinator.open(key: key, initialState: ["text": .string("start")], status: .waiting)

    _ = coordinator.editField(key: key, field: "text", value: .string("edited"))
    let ticket = try #require(coordinator.takePendingSave(key: key))
    coordinator.beginTerminalAction(key: key)
    #expect(coordinator.shouldSend(key: key, ticket: ticket) == false)
    coordinator.finishSave(key: key, ticket: ticket, succeeded: false)

    #expect(coordinator.endTerminalAction(key: key, succeeded: false) == true)
    #expect(coordinator.hasPendingSave(key: key) == true)
    let retryTicket = try #require(coordinator.takePendingSave(key: key))
    #expect(retryTicket.state == ["text": .string("edited")])
  }
}
