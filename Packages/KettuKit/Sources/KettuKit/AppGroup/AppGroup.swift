import Foundation
import os

/// The container the app shares with its widgets and its share extension.
public enum AppGroup {
  public static let id = "group.sh.kettu.ios"

  /// Nil in a build without the App Group entitlement.
  public static var container: URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: id)
  }
}

/// A value kept as JSON in one file, replaced whole on each write.
public struct AppGroupFile<Value: Codable & Sendable>: Sendable {
  public let url: URL
  private let protection: Data.WritingOptions

  init(url: URL, protection: Data.WritingOptions) {
    self.url = url
    self.protection = protection
  }

  /// What the app last read of its hosts' plan limits. Readable once the device is first
  /// unlocked, since the widgets show it on the Lock Screen.
  public static func usage(in folder: URL) -> Self where Value == UsageSnapshot {
    Self(url: folder.appending(path: "usage.json"), protection: .completeFileProtectionUntilFirstUserAuthentication)
  }

  /// Session titles and projects: readable only while the device is unlocked, written either way.
  public static func shareChoices(in folder: URL) -> Self where Value == ShareChoices {
    Self(url: folder.appending(path: "share-choices.json"), protection: .completeFileProtectionUnlessOpen)
  }

  public func read() -> Value? {
    guard let data = try? Data(contentsOf: url) else { return nil }
    do {
      return try JSONDecoder().decode(Value.self, from: data)
    } catch {
      Logger.appGroup.error("\(url.lastPathComponent) is invalid: \(error.localizedDescription)")
      return nil
    }
  }

  /// Whether the file is there and cannot be read, as a protected one on a locked phone.
  public var isUnreadable: Bool { Self.isUnreadable(url) }

  static func isUnreadable(_ url: URL) -> Bool {
    FileManager.default.fileExists(atPath: url.path) && (try? Data(contentsOf: url)) == nil
  }

  /// Whether a new value has to wait: a locked phone lets neither what was written last nor what a
  /// new one is made from be read, and writing then would empty the file.
  public func mustKeep(last written: Value?, sourcesUnread: Bool) -> Bool {
    sourcesUnread || written == nil && isUnreadable
  }

  public func write(_ value: Value) throws {
    let data = try JSONEncoder().encode(value)
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    try data.write(to: url, options: [.atomic, protection])
  }
}

extension Logger {
  static let appGroup = Logger(subsystem: "sh.kettu.ios", category: "app-group")
}
