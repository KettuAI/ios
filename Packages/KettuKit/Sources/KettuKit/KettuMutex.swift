import Foundation
import os

/// A lock-guarded box with the same shape as `Synchronization.KettuMutex`, which requires iOS 18.
/// Backed by `OSAllocatedUnfairLock` (iOS 16+) so the core and all UI targets share one type.
public nonisolated struct KettuMutex<Value>: @unchecked Sendable {
  private let lock: OSAllocatedUnfairLock<Value>

  public init(_ value: Value) {
    lock = OSAllocatedUnfairLock(uncheckedState: value)
  }

  public func withLock<R>(_ body: (inout Value) throws -> R) rethrows -> R {
    try lock.withLockUnchecked(body)
  }

  public func withLockIfAvailable<R>(_ body: (inout Value) throws -> R) rethrows -> R? {
    try lock.withLockIfAvailableUnchecked(body)
  }
}
