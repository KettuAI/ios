import ImageIO
import KettuKit
import Observation
import SwiftUI
import UIKit

/// Displays, downsamples, and retries the signed-in account's avatar with a memory-only URLCache.
@Observable
@MainActor
final class AccountAvatars {
  static let shared = AccountAvatars()
  static let folder = URL.cachesDirectory.appending(path: "AccountAvatar", directoryHint: .isDirectory)

  private(set) var currentURL: URL?
  private var images: [Int: UIImage] = [:]

  @ObservationIgnored private let urlCache = URLCache(memoryCapacity: 4 * 1024 * 1024, diskCapacity: 0)
  @ObservationIgnored private let cache: AccountAvatarCache
  @ObservationIgnored private var rawData: Data?
  @ObservationIgnored private var accountId: String?
  @ObservationIgnored private var pixelSizes: Set<Int> = []
  @ObservationIgnored private var generation = 0
  @ObservationIgnored private var syncTask: Task<Void, Never>?
  @ObservationIgnored private var retryTask: Task<Void, Never>?
  @ObservationIgnored private var foreground = true
  @ObservationIgnored private var online = true

  private init() {
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieStorage = nil
    config.httpShouldSetCookies = false
    config.urlCache = urlCache
    config.timeoutIntervalForRequest = 10
    let cacheRef = urlCache
    let session = URLSession(configuration: config)
    cache = AccountAvatarCache(
      folder: Self.folder, validate: Self.canDecode, onClear: { cacheRef.removeAllCachedResponses() },
      fetch: AccountAvatarCache.urlSessionFetcher(session: session, validate: Self.canDecode))
  }

  func matches(_ url: URL?) -> Bool { url != nil && url == currentURL }
  func image(for url: URL, pixelSize: Int) -> UIImage? { url == currentURL ? images[pixelSize] : nil }

  func syncAccount(accountId: String?, avatarURL: URL?) {
    if self.accountId != accountId || currentURL != avatarURL {
      generation += 1
      retryTask?.cancel()
      images.removeAll()
      rawData = nil
      self.accountId = accountId
      currentURL = avatarURL
      if let accountId, let avatarURL,
        let disk = AccountAvatarCache.readDisk(
          folder: Self.folder, accountId: accountId, url: avatarURL, validate: Self.canDecode)
      {
        rawData = disk
        for size in (pixelSizes.isEmpty ? [108, 228] : Array(pixelSizes)) {
          images[size] = Self.decode(disk, pixelSize: size)
        }
      }
    }
    let prev = syncTask
    syncTask = Task {
      await prev?.value
      await cache.syncAccount(accountId: accountId, avatarURL: avatarURL)
    }
  }

  func load(_ url: URL, pixelSize: Int) async {
    pixelSizes.insert(pixelSize)
    let gen = generation
    if let rawData, images[pixelSize] == nil, url == currentURL {
      await apply(rawData, url: url, sizes: [pixelSize], generation: gen)
    }
    await syncTask?.value
    guard generation == gen, currentURL == url, online else { return }
    if let data = await cache.load(url), generation == gen, currentURL == url,
      data != rawData || pixelSizes.contains(where: { images[$0] == nil })
    {
      await apply(data, url: url, sizes: Array(pixelSizes), generation: gen)
    }
    guard generation == gen, currentURL == url, foreground, online,
      let delay = await cache.nextRetryDelay(), generation == gen, currentURL == url
    else { return }
    retryTask?.cancel()
    retryTask = Task { [weak self] in
      try? await Task.sleep(for: .seconds(max(AccountAvatarCache.minAttemptInterval, delay)))
      guard !Task.isCancelled, let self else { return }
      await self.load(url, pixelSize: self.pixelSizes.max() ?? 108)
    }
  }

  func setForeground(_ value: Bool) {
    foreground = value
    value ? retryNow() : retryTask?.cancel()
  }

  func setOnline(_ value: Bool) {
    online = value
    if !value { retryTask?.cancel() }
  }

  func networkRecovered() { retryNow() }

  private func retryNow() {
    guard foreground, online, let url = currentURL else { return }
    retryTask?.cancel()
    Task { [weak self] in
      guard let self else { return }
      await self.cache.resetRetries()
      await self.load(url, pixelSize: self.pixelSizes.max() ?? 108)
    }
  }

  private func apply(_ data: Data, url: URL, sizes: [Int], generation gen: Int) async {
    let decoded = await Task.detached(priority: .utility) {
      sizes.compactMap { size in Self.decode(data, pixelSize: size).map { (size, $0) } }
    }.value
    guard generation == gen, currentURL == url else { return }
    rawData = data
    for (size, image) in decoded { images[size] = image }
  }

  nonisolated static func canDecode(_ data: Data) -> Bool {
    guard let src = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary)
    else { return false }
    return CGImageSourceGetCount(src) > 0
  }

  nonisolated static func decode(_ data: Data, pixelSize: Int) -> UIImage? {
    let target = max(1, pixelSize)
    guard let src = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary),
      let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
      let w = props[kCGImagePropertyPixelWidth] as? Double, let h = props[kCGImagePropertyPixelHeight] as? Double,
      w > 0, h > 0
    else { return nil }
    let maxPixel = min(target * 4, max(target, Int(ceil(Double(target) * max(w, h) / min(w, h)))))
    let opts: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: maxPixel, kCGImageSourceShouldCacheImmediately: true,
    ]
    return CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary).map { UIImage(cgImage: $0) }
  }
}

/// Shared circular image overlay for `AccountAvatar` and `SwarmYouMark`.
struct AccountAvatarImage: View {
  let url: URL?
  let size: CGFloat
  @Environment(\.displayScale) private var displayScale

  var body: some View {
    if let url {
      let pixelSize = max(1, Int(ceil(size * displayScale)))
      Group {
        if let image = AccountAvatars.shared.image(for: url, pixelSize: pixelSize) {
          Image(uiImage: image).resizable().scaledToFill()
        } else {
          Color.clear
        }
      }
      .clipShape(Circle())
      .task(id: url) { await AccountAvatars.shared.load(url, pixelSize: pixelSize) }
    }
  }
}
