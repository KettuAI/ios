import Foundation

/// The last good picture belongs to both the account and the exact image URL.
public struct CachedAvatar: Codable, Sendable {
  public let id: String
  public let url: URL
  public let data: Data

  public init(id: String, url: URL, data: Data) {
    self.id = id
    self.url = url
    self.data = data
  }

  public func write(to file: URL) throws {
    try PropertyListEncoder().encode(self).write(to: file, options: .atomic)
  }

  public static func read(from file: URL, id: String, url: URL) -> Data? {
    guard let data = try? Data(contentsOf: file),
      let saved = try? PropertyListDecoder().decode(Self.self, from: data),
      saved.id == id, saved.url == url
    else { return nil }
    return saved.data
  }
}
