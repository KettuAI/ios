import UIKit

/// Calls `read` once the device is unlocked, and each time the app comes back to the front, should
/// the notice of the unlock have been missed. For what a launch before the first unlock could not
/// read; the observers last as long as the app.
func readAgainAfterUnlock(_ read: @escaping @MainActor () -> Void) {
  let notices = [
    UIApplication.protectedDataDidBecomeAvailableNotification, UIApplication.willEnterForegroundNotification,
  ]
  for name in notices {
    NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { _ in
      MainActor.assumeIsolated { read() }
    }
  }
}
