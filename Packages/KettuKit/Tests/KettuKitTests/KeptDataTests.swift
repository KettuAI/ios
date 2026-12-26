import Foundation
import Testing

@testable import KettuKit

/// A locked file is one that is there without the permission to read it.
@Suite struct KeptDataReads {
  private let folder = FileManager.default.temporaryDirectory.appending(path: "kept-\(UUID().uuidString)")

  private var file: AppGroupFile<[String]> {
    AppGroupFile(url: folder.appending(path: "value.json"), protection: [])
  }

  private var preferences: URL { folder.appending(path: "preferences.plist") }

  private func lock(_ url: URL, _ locked: Bool = true) throws {
    try FileManager.default.setAttributes([.posixPermissions: locked ? 0 : 0o600], ofItemAtPath: url.path)
  }

  private func read(fallback: [String]? = nil) -> [String]? {
    KeptData.read(file, preferences: preferences, fallback: { fallback }, unset: [])
  }

  @Test func tellsWhatCannotBeReadFromWhatWasNeverKept() throws {
    defer { try? FileManager.default.removeItem(at: folder) }
    #expect(read() == [])
    #expect(read(fallback: ["older"]) == ["older"])

    try file.write(["chosen"])
    try lock(file.url)
    #expect(KeptData.isUnreadable(file.url))
    #expect(read(fallback: ["older"]) == nil)
    try lock(file.url, false)
    #expect(read() == ["chosen"])
  }

  @Test func takesLockedPreferencesAsUnread() throws {
    defer { try? FileManager.default.removeItem(at: folder) }
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    try PropertyListSerialization.data(fromPropertyList: ["key": "value"], format: .binary, options: 0)
      .write(to: preferences)
    try lock(preferences)
    #expect(read() == nil)
    #expect(KeptData.preference("key", in: preferences) == nil)
    try lock(preferences, false)
    #expect(read() == [])
    #expect(KeptData.preference("key", in: preferences) as? String == "value")
  }

  @Test func saysWhetherTheThemeCacheCanBeRead() throws {
    defer { try? FileManager.default.removeItem(at: folder) }
    let cache = KettuThemeCache(rootDirectory: folder)
    #expect(!cache.isUnreadable)
    try cache.saveSelection(KettuThemeSelectionRecord(selectedId: "chosen"))
    #expect(!cache.isUnreadable)
    try lock(folder.appending(path: "selection.json"))
    #expect(cache.isUnreadable)
    try lock(folder.appending(path: "selection.json"), false)
    #expect(cache.load().selection.selectedId == "chosen")
  }
}
