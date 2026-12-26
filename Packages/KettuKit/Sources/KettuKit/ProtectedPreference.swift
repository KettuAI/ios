import Foundation

/// Distinguishes a preference file that exists but cannot be read (as before the first unlock)
/// from an unset key and a stored value.
public enum PreferenceLookup<Value: Equatable & Sendable>: Equatable, Sendable {
  case value(Value)
  case unset
  case unreadable

  /// The stored value when present, otherwise nil.
  public var value: Value? {
    if case .value(let stored) = self { return stored }
    return nil
  }

  /// Default URL of `UserDefaults.standard`'s plist for the main bundle.
  public static var standardPlistURL: URL {
    URL.libraryDirectory.appending(path: "Preferences/\(Bundle.main.bundleIdentifier ?? "").plist")
  }

  /// Reads `key` while treating an existing unreadable plist as `.unreadable`.
  /// Does not consult `UIApplication.isProtectedDataAvailable`, which is `false` on every screen
  /// lock even when Class C preferences remain readable after the first unlock. Once the plist is
  /// readable, honors in-memory `defaults` values (covering unflushed writes and launch arguments),
  /// then falls back to the plist directly to bypass stale misses from before unlock.
  public static func read(
    _ key: String,
    from defaults: UserDefaults = .standard,
    plistURL: URL = standardPlistURL
  ) -> PreferenceLookup<Value> {
    var plist: [String: Any]?
    if FileManager.default.fileExists(atPath: plistURL.path) {
      guard let data = try? Data(contentsOf: plistURL) else { return .unreadable }
      plist = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any]
    }
    if let cached = defaults.object(forKey: key) as? Value { return .value(cached) }
    if let stored = plist?[key] as? Value { return .value(stored) }
    return .unset
  }
}

extension PreferenceLookup where Value == Bool {
  /// Unset keeps the default-on behavior; unreadable fails closed so a user who disabled the relay
  /// is not routed through it before preferences can be read.
  public var relayAllowed: Bool {
    switch self {
    case .value(let on): on
    case .unset: true
    case .unreadable: false
    }
  }
}
