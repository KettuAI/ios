import Foundation
import Testing

@testable import KettuKit

/// A locked file is one that is there without the permission to read it. The files are written
/// without data protection, which a Mac with its screen locked would enforce.
@Suite struct LockedSnapshots {
  private let folder = FileManager.default.temporaryDirectory.appending(path: "locked-\(UUID().uuidString)")

  private func lock(_ url: URL, _ locked: Bool = true) throws {
    try FileManager.default.setAttributes([.posixPermissions: locked ? 0 : 0o600], ofItemAtPath: url.path)
  }

  @Test func keepsASnapshotThatCannotBeReadAndWritesAnEmptyOneOtherwise() throws {
    defer { try? FileManager.default.removeItem(at: folder) }
    let file = AppGroupFile<SessionsSnapshot>(url: folder.appending(path: "sessions.json"), protection: [])
    // Nothing written yet, as on a first launch.
    #expect(!file.mustKeep(last: file.read(), sourcesUnread: false))

    try file.write(SessionsSnapshot(needs: 1, running: 2, rows: []))
    try lock(file.url)
    #expect(file.mustKeep(last: file.read(), sourcesUnread: false))

    // Read again once unlocked: a new snapshot, empty too, takes its place.
    try lock(file.url, false)
    #expect(!file.mustKeep(last: file.read(), sourcesUnread: false))
    #expect(file.mustKeep(last: file.read(), sourcesUnread: true))
  }

  @Test func tellsSavedListsThatCannotBeReadFromNoneSaved() throws {
    defer { try? FileManager.default.removeItem(at: folder) }
    let cache = DeviceCache(folder: folder, delay: 0)
    #expect(!cache.listsUnreadable("host"))

    cache.save(CachedLists(savedAt: .now, sessions: [], projects: [], agents: [], agentOptions: []), for: "host")
    cache.flushNow()
    let files = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)?.allObjects as? [URL]
    let file = try #require(files?.first { $0.lastPathComponent == "lists.json" })
    // The cache protects what it writes; a plain file stands in for it.
    try FileManager.default.removeItem(at: file)
    try Data("{}".utf8).write(to: file)
    #expect(!cache.listsUnreadable("host"))
    try lock(file)
    #expect(cache.listsUnreadable("host"))
    try lock(file, false)
    #expect(!cache.listsUnreadable("host"))
  }
}
