import Foundation

/// Persists the account's last loaded avatar and retries failures on a fixed schedule.
/// HTTP caching and 304 checks are left to `URLSession` and its cache.
public actor AccountAvatarCache {
  public static let maxBytes = 2 * 1024 * 1024
  public static let retryDelays: [TimeInterval] = [5, 30, 120]
  public static let minAttemptInterval: TimeInterval = 2

  public typealias Fetcher = @Sendable (URLRequest) async -> Data?
  public typealias Validator = @Sendable (Data) -> Bool

  private struct Owner: Codable {
    let accountId: String
    let url: String
  }

  private let folder: URL?
  private let validate: Validator
  private let fetch: Fetcher
  private let now: @Sendable () -> Date
  private let onClear: @Sendable () -> Void

  private var accountId: String?
  private var activeURL: URL?
  private var imageData: Data?
  private var failureCount = 0
  private var lastAttemptAt: Date?
  private var inFlight: Task<Data?, Never>?
  private var generation = 0
  private var synced = false

  public init(
    folder: URL?,
    now: @escaping @Sendable () -> Date = { .now },
    validate: @escaping Validator = { !$0.isEmpty },
    onClear: @escaping @Sendable () -> Void = {},
    fetch: @escaping Fetcher
  ) {
    self.folder = folder
    self.now = now
    self.validate = validate
    self.onClear = onClear
    self.fetch = fetch
  }

  /// Reads the persisted avatar synchronously when it matches `accountId` and `url`.
  public static func readDisk(
    folder: URL, accountId: String, url: URL, validate: (Data) -> Bool = { !$0.isEmpty }
  ) -> Data? {
    guard let meta = try? Data(contentsOf: folder.appending(path: "avatar.json")),
      let owner = try? JSONDecoder().decode(Owner.self, from: meta),
      owner.accountId == accountId, owner.url == url.absoluteString,
      let data = try? Data(contentsOf: folder.appending(path: "avatar.bin")),
      !data.isEmpty, data.count <= maxBytes, validate(data)
    else { return nil }
    return data
  }

  /// Fetches with `URLSession`'s default cache policy and rejects oversized or non-image bodies.
  public static func urlSessionFetcher(
    session: URLSession, validate: @escaping Validator = { !$0.isEmpty }
  ) -> Fetcher {
    { request in
      guard let scheme = request.url?.scheme?.lowercased(), scheme == "https" || scheme == "http" else { return nil }
      do {
        let (bytes, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode),
          http.expectedContentLength <= Int64(maxBytes)
        else { return nil }
        if let mime = http.mimeType?.lowercased(),
          mime.contains("svg") || (!mime.hasPrefix("image/") && mime != "application/octet-stream")
        {
          return nil
        }
        var data = Data()
        for try await byte in bytes {
          if data.count >= maxBytes { return nil }
          data.append(byte)
        }
        return !data.isEmpty && validate(data) ? data : nil
      } catch { return nil }
    }
  }

  public func syncAccount(accountId: String?, avatarURL: URL?) {
    if synced && self.accountId == accountId && activeURL == avatarURL { return }
    let coldStart = !synced && accountId != nil
    synced = true
    generation += 1
    inFlight?.cancel()
    inFlight = nil
    imageData = nil
    failureCount = 0
    lastAttemptAt = nil
    if !coldStart { onClear() }
    self.accountId = accountId
    activeURL = avatarURL
    if let folder, let accountId, let avatarURL,
      let disk = Self.readDisk(folder: folder, accountId: accountId, url: avatarURL, validate: validate)
    {
      imageData = disk
    } else if let folder {
      try? FileManager.default.removeItem(at: folder.appending(path: "avatar.bin"))
      try? FileManager.default.removeItem(at: folder.appending(path: "avatar.json"))
    }
  }

  public func cached(for url: URL) -> Data? { activeURL == url ? imageData : nil }
  public func resetRetries() { failureCount = 0 }

  public func nextRetryDelay() -> TimeInterval? {
    guard failureCount > 0, failureCount <= Self.retryDelays.count, let lastAttemptAt else { return nil }
    return max(0, Self.retryDelays[failureCount - 1] - now().timeIntervalSince(lastAttemptAt))
  }

  public func load(_ url: URL) async -> Data? {
    guard activeURL == url else { return nil }
    if let inFlight { return await inFlight.value }
    let current = now()
    if let lastAttemptAt, current.timeIntervalSince(lastAttemptAt) < Self.minAttemptInterval { return imageData }
    if failureCount > Self.retryDelays.count || (nextRetryDelay() ?? 0) > 0 { return imageData }
    lastAttemptAt = current
    let (gen, ownerId, fetch) = (generation, accountId, self.fetch)
    let task = Task<Data?, Never> { [self] in
      let data = await fetch(URLRequest(url: url))
      return await self.finish(url, generation: gen, ownerId: ownerId, data: data)
    }
    inFlight = task
    return await task.value
  }

  private func finish(_ url: URL, generation gen: Int, ownerId: String?, data: Data?) -> Data? {
    guard gen == generation, activeURL == url else { return nil }
    inFlight = nil
    guard let data, !data.isEmpty, data.count <= Self.maxBytes, validate(data) else {
      failureCount += 1
      return imageData
    }
    failureCount = 0
    imageData = data
    if let folder, let ownerId {
      try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try? data.write(to: folder.appending(path: "avatar.bin"), options: .atomic)
      let meta = try? JSONEncoder().encode(Owner(accountId: ownerId, url: url.absoluteString))
      try? meta?.write(to: folder.appending(path: "avatar.json"), options: .atomic)
    }
    return data
  }
}
