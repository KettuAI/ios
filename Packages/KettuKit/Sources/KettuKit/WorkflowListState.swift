/// What the list of a computer's workflows shows. It is empty only after a read that found none.
public enum WorkflowListState: Hashable, Sendable {
  /// The workflows read so far; `stale` when the last read failed.
  case listed(stale: Bool)
  case empty, failed, offline, loading

  public init(isEmpty: Bool, loaded: Bool, failed: Bool, offline: Bool) {
    if !isEmpty {
      self = .listed(stale: failed)
    } else if loaded && !failed {
      self = .empty
    } else if offline {
      self = .offline
    } else {
      self = loaded ? .failed : .loading
    }
  }
}
