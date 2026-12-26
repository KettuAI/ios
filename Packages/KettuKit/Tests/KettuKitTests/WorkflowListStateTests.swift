import Testing

@testable import KettuKit

struct WorkflowListStateTests {
  @Test func isEmptyOnlyAfterAReadThatFoundNone() {
    #expect(WorkflowListState(isEmpty: true, loaded: true, failed: false, offline: false) == .empty)
    #expect(WorkflowListState(isEmpty: true, loaded: true, failed: true, offline: false) == .failed)
    #expect(WorkflowListState(isEmpty: true, loaded: true, failed: true, offline: true) == .offline)
    #expect(WorkflowListState(isEmpty: true, loaded: false, failed: false, offline: false) == .loading)
    #expect(WorkflowListState(isEmpty: true, loaded: false, failed: false, offline: true) == .offline)
  }

  @Test func keepsTheListWhenALaterReadFails() {
    #expect(WorkflowListState(isEmpty: false, loaded: true, failed: true, offline: false) == .listed(stale: true))
    #expect(WorkflowListState(isEmpty: false, loaded: true, failed: false, offline: true) == .listed(stale: false))
  }
}
