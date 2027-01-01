import Foundation

/// What is kept on the device cannot be read before the first unlock after a restart, which is not
/// the same as nothing having been kept: what could not be read must not be written over.
public enum KeptData {
  /// The file `UserDefaults.standard` is kept in.
  public static var preferencesFile: URL {
    URL.libraryDirectory.appending(path: "Preferences/\(Bundle.main.bundleIdentifier ?? "").plist")
  }

  /// Whether `file` is there and cannot be read, as a protected one before the first unlock.
  public static func isUnreadable(_ file: URL) -> Bool {
    FileManager.default.fileExists(atPath: file.path) && (try? Data(contentsOf: file)) == nil
  }

  /// `key` as the preferences' file has it, in case the process still holds what it read of
  /// `UserDefaults` while the file was locked.
  public static func preference(_ key: String, in file: URL = preferencesFile) -> Any? {
    guard let data = try? Data(contentsOf: file) else { return nil }
    let all = try? PropertyListSerialization.propertyList(from: data, format: nil)
    return (all as? [String: Any])?[key]
  }

  /// A value kept in `file`, or before that in the preferences as `fallback` reads it; `unset` when
  /// neither was ever written, and nil when one is there and cannot be read.
  public static func read<Value>(
    _ file: AppGroupFile<Value>?, preferences: URL = preferencesFile, fallback: () -> Value?,
    unset: @autoclosure () -> Value
  ) -> Value? {
    // Whether each is locked is asked before it is read, or an unlock between the two would pass
    // for nothing having been kept.
    let fileLocked = file.map { isUnreadable($0.url) } ?? false
    if let value = file?.read() { return value }
    if fileLocked { return nil }
    let preferencesLocked = isUnreadable(preferences)
    if let value = fallback() { return value }
    return preferencesLocked ? nil : unset()
  }
}
