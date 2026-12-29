import Foundation
import KettuKit
import Testing

struct CachedAvatarTests {
  @Test func matchesAccountAndURL() throws {
    let file = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: file) }
    let url = try #require(URL(string: "https://example.org/avatar"))
    let data = Data([1, 2, 3])
    try CachedAvatar(id: "a", url: url, data: data).write(to: file)
    #expect(CachedAvatar.read(from: file, id: "a", url: url) == data)
    #expect(CachedAvatar.read(from: file, id: "b", url: url) == nil)
    #expect(CachedAvatar.read(from: file, id: "a", url: url.appending(path: "new")) == nil)
    try Data().write(to: file)
    #expect(CachedAvatar.read(from: file, id: "a", url: url) == nil)
  }
}
