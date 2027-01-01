import Foundation

// Control Lane raw file reads (`file.read`), live ZIP directory/multi-file archives (`file.archive`),
// and host-wide filesystem browsing/editing (`fs.*`).

/// `file.read`: arbitrary file byte-range slice returned over Control Lane.
public enum RawFileRead: Hashable, Sendable {
  case granted(name: String, size: Int, offset: Int, length: Int, bytes: Data)
  case notFound
  case isDirectory
  case forbidden
  case unsupported(kind: String)

  init(json: JSONValue) throws {
    let kind = json["kind"]?.stringValue ?? ""
    switch kind {
    case "granted":
      guard let bytes = json["bytes"]?.bytesValue else {
        throw HostRequestError(code: "internal", message: t("The host sent a malformed answer."))
      }
      self = .granted(
        name: json["name"]?.stringValue ?? "download",
        size: json["size"]?.intValue ?? bytes.count,
        offset: json["offset"]?.intValue ?? 0,
        length: json["length"]?.intValue ?? bytes.count,
        bytes: bytes)
    case "not_found": self = .notFound
    case "is_directory": self = .isDirectory
    case "forbidden": self = .forbidden
    default: self = .unsupported(kind: kind)
    }
  }

  /// Why a download stops at an answer that carries no bytes.
  fileprivate var failure: HostRequestError {
    switch self {
    case .isDirectory: HostRequestError(code: "invalid_params", message: t("That path is a folder."))
    case .forbidden: HostRequestError(code: "forbidden", message: t("Access to this file was refused."))
    case .unsupported(let kind):
      HostRequestError(code: "unsupported", message: "Unsupported file read result: \(kind)")
    case .notFound, .granted: HostRequestError(code: "not_found", message: t("File not found on the host."))
    }
  }
}

/// `file.archive`: live-streamed ZIP archive returned over Control Lane.
public enum FileArchiveResult: Hashable, Sendable {
  case granted(archiveName: String, entryCount: Int, totalBytes: Int, bytes: Data)
  case notFound
  case forbidden
  case unsupported(kind: String)

  init(json: JSONValue) throws {
    let kind = json["kind"]?.stringValue ?? ""
    switch kind {
    case "granted":
      guard let bytes = json["bytes"]?.bytesValue else {
        throw HostRequestError(code: "internal", message: t("The host sent a malformed answer."))
      }
      let archiveName =
        Self.nonEmpty(json["archiveName"]?.stringValue)
        ?? Self.nonEmpty(json["name"]?.stringValue)
        ?? "archive.zip"
      let entryCount = json["entryCount"]?.intValue ?? json["fileCount"]?.intValue ?? 0
      self = .granted(
        archiveName: archiveName,
        entryCount: entryCount,
        totalBytes: json["totalBytes"]?.intValue ?? bytes.count,
        bytes: bytes)
    case "not_found": self = .notFound
    case "forbidden": self = .forbidden
    default: self = .unsupported(kind: kind)
    }
  }

  private static func nonEmpty(_ value: String?) -> String? {
    guard let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
      return nil
    }
    return trimmed
  }
}

/// Quick-access filesystem root returned by `fs.roots`.
public struct HostFsRoot: Codable, Hashable, Sendable, Identifiable {
  public var label: String
  public var path: String
  public var kind: String
  public var id: String { path }

  public init(label: String, path: String, kind: String) {
    self.label = label
    self.path = path
    self.kind = kind
  }
}

public struct HostFsRootsResult: Codable, Hashable, Sendable {
  public var home: String
  public var sep: String
  public var roots: [HostFsRoot]

  public init(home: String, sep: String = "/", roots: [HostFsRoot] = []) {
    self.home = home
    self.sep = sep
    self.roots = roots
  }

  private enum CodingKeys: String, CodingKey {
    case home, sep, roots
  }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    home = try c.decode(String.self, forKey: .home)
    sep = try c.decodeIfPresent(String.self, forKey: .sep) ?? "/"
    roots = try c.decodeIfPresent([HostFsRoot].self, forKey: .roots) ?? []
  }
}

/// One entry inside a host-wide directory listing (`fs.listDir`).
public struct HostFsEntry: Codable, Hashable, Sendable, Identifiable {
  public var name: String
  public var path: String
  /// `"file"`, `"dir"`, or `"symlink"`.
  public var kind: String
  public var targetKind: String?
  public var size: Int
  public var mtimeMs: Double
  public var hidden: Bool
  public var readable: Bool
  public var writable: Bool

  public var id: String { path }
  public var isDirectory: Bool { kind == "dir" || (kind == "symlink" && targetKind == "dir") }

  public init(
    name: String, path: String, kind: String, targetKind: String? = nil, size: Int = 0,
    mtimeMs: Double = 0, hidden: Bool = false, readable: Bool = true, writable: Bool = true
  ) {
    self.name = name
    self.path = path
    self.kind = kind
    self.targetKind = targetKind
    self.size = size
    self.mtimeMs = mtimeMs
    self.hidden = hidden
    self.readable = readable
    self.writable = writable
  }

  private enum CodingKeys: String, CodingKey {
    case name, path, kind, targetKind, size, mtimeMs, hidden, readable, writable
  }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    name = try c.decode(String.self, forKey: .name)
    path = try c.decode(String.self, forKey: .path)
    kind = try c.decode(String.self, forKey: .kind)
    targetKind = try c.decodeIfPresent(String.self, forKey: .targetKind)
    size = try c.decodeIfPresent(Int.self, forKey: .size) ?? 0
    mtimeMs = try c.decodeIfPresent(Double.self, forKey: .mtimeMs) ?? 0
    hidden = try c.decodeIfPresent(Bool.self, forKey: .hidden) ?? false
    readable = try c.decodeIfPresent(Bool.self, forKey: .readable) ?? true
    writable = try c.decodeIfPresent(Bool.self, forKey: .writable) ?? true
  }
}

public struct HostFsListDirResult: Codable, Hashable, Sendable {
  public var path: String
  public var parent: String?
  public var entries: [HostFsEntry]
  public var truncated: Bool

  public init(path: String, parent: String?, entries: [HostFsEntry], truncated: Bool) {
    self.path = path
    self.parent = parent
    self.entries = entries
    self.truncated = truncated
  }

  private enum CodingKeys: String, CodingKey {
    case path, parent, entries, truncated
  }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    path = try c.decode(String.self, forKey: .path)
    parent = try c.decodeIfPresent(String.self, forKey: .parent)
    entries = try c.decodeIfPresent([HostFsEntry].self, forKey: .entries) ?? []
    truncated = try c.decodeIfPresent(Bool.self, forKey: .truncated) ?? false
  }
}

public struct HostFsWriteResult: Codable, Hashable, Sendable {
  public var version: String
  public var size: Int

  public init(version: String, size: Int) {
    self.version = version
    self.size = size
  }
}

extension HostClient {
  /// Reads a byte slice of any file on the host via `file.read` (Control Lane).
  public func readRawFile(
    path: String, projectPath: String? = nil, offset: Int? = nil, length: Int? = nil
  ) async throws -> RawFileRead {
    var params: JSONObject = ["path": .string(path)]
    if let projectPath { params["projectPath"] = .string(projectPath) }
    if let offset { params["offset"] = .int(offset) }
    if let length { params["length"] = .int(length) }
    return try RawFileRead(json: try await channel.request("file.read", .object(params)))
  }

  /// Downloads an entire file to a temporary local URL by chunked `file.read` calls, with progress.
  public func downloadFileToTemp(
    path: String, projectPath: String? = nil, chunkSize: Int = 2 * 1024 * 1024,
    onProgress: (@Sendable (_ received: Int, _ total: Int) -> Void)? = nil
  ) async throws -> (url: URL, name: String, size: Int) {
    let first = try await readRawFile(path: path, projectPath: projectPath, offset: 0, length: chunkSize)
    // A part asked for before the caller gave up still arrives, and ends the download there.
    try Task.checkCancellation()
    guard case .granted(let name, let totalSize, _, _, let firstBytes) = first else { throw first.failure }
    let safeName = name.isEmpty ? FilePath.name(path) : name
    let folder = FileManager.default.temporaryDirectory.appending(
      path: "kettu-dl-\(UUID().uuidString)", directoryHint: .isDirectory)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let fileURL = folder.appending(path: safeName)
    var complete = false
    defer { if !complete { try? FileManager.default.removeItem(at: folder) } }
    FileManager.default.createFile(atPath: fileURL.path, contents: nil)
    let handle = try FileHandle(forWritingTo: fileURL)
    defer { try? handle.close() }
    if !firstBytes.isEmpty { try handle.write(contentsOf: firstBytes) }
    var received = firstBytes.count
    onProgress?(received, totalSize)
    while received < totalSize {
      let next = try await readRawFile(path: path, projectPath: projectPath, offset: received, length: chunkSize)
      try Task.checkCancellation()
      guard case .granted(_, _, _, let got, let bytes) = next else { throw next.failure }
      // A file cut shorter while it downloads must not pass for the whole of it.
      guard got > 0 else { throw RawFileRead.notFound.failure }
      try handle.write(contentsOf: bytes)
      received += got
      onProgress?(received, totalSize)
    }
    complete = true
    return (fileURL, safeName, totalSize)
  }

  /// The part a video download reads at a time. A part is one round trip, and progress moves once a
  /// part: at 100 KB/s this is under three seconds a step, while the round trips stay a small share
  /// of the time.
  public static let videoDownloadPart = 256 * 1024

  /// Downloads a video to a temporary file with `file.read`, or with `media.read` when the host is
  /// missing the method or cannot resolve the file reference. Transport errors still propagate.
  public func downloadVideoToTemp(
    path: String, projectPath: String, sessionId: String?, name: String,
    onProgress: (@Sendable (_ received: Int, _ total: Int) -> Void)? = nil
  ) async throws -> URL {
    let part = Self.videoDownloadPart
    do {
      return try await downloadFileToTemp(
        path: path, projectPath: projectPath, chunkSize: part, onProgress: onProgress
      ).url
    } catch let error as HostRequestError
      where error.unknownMethod || error.code == "not_found" || error.code == "invalid_params"
    {
      // A file URI may only resolve through the same media reader as the player.
    }
    try Task.checkCancellation()
    let first = try await readMediaResolvingFallback(
      projectPath: projectPath, path: path, sessionId: sessionId, offset: 0, length: part)
    try Task.checkCancellation()
    guard case .granted(let info, _, _, let firstBytes) = first.read else {
      throw HostRequestError(code: "unavailable", message: t("Couldn't download this video."))
    }
    let folder = FileManager.default.temporaryDirectory.appending(
      path: "kettu-dl-\(UUID().uuidString)", directoryHint: .isDirectory)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    var complete = false
    defer { if !complete { try? FileManager.default.removeItem(at: folder) } }
    let url = folder.appending(component: MediaFileSafety.safeFileName(name, fallback: "video.mp4"))
    FileManager.default.createFile(atPath: url.path, contents: nil)
    let handle = try FileHandle(forWritingTo: url)
    defer { try? handle.close() }
    if !firstBytes.isEmpty { try handle.write(contentsOf: firstBytes) }
    var received = firstBytes.count
    onProgress?(received, info.size)
    while received < info.size {
      let next = try await readMedia(
        projectPath: projectPath, path: first.resolvedPath ?? path, sessionId: sessionId,
        offset: received, length: part)
      try Task.checkCancellation()
      guard case .granted(_, _, let got, let bytes) = next, got > 0 else {
        throw HostRequestError(code: "unavailable", message: t("Couldn't download this video."))
      }
      try handle.write(contentsOf: bytes)
      received += got
      onProgress?(received, info.size)
    }
    complete = true
    return url
  }

  /// Requests a live-streamed ZIP archive of one or more host paths via `file.archive`.
  public func archiveFiles(
    paths: [String], projectPath: String? = nil, archiveName: String? = nil
  ) async throws -> FileArchiveResult {
    var params: JSONObject = ["paths": .array(paths.map(JSONValue.string))]
    if let projectPath { params["projectPath"] = .string(projectPath) }
    if let archiveName = archiveName?.trimmingCharacters(in: .whitespacesAndNewlines), !archiveName.isEmpty {
      params["archiveName"] = .string(archiveName)
    }
    return try FileArchiveResult(json: try await channel.request("file.archive", .object(params)))
  }

  // MARK: Host-wide filesystem (`fs.*`)

  public func fsRoots() async throws -> HostFsRootsResult {
    try await call("fs.roots")
  }

  public func fsListDir(
    path: String, includeHidden: Bool = false, limit: Int? = nil
  ) async throws -> HostFsListDirResult {
    var params: JSONObject = ["path": .string(path), "includeHidden": .bool(includeHidden)]
    if let limit { params["limit"] = .int(limit) }
    return try await call("fs.listDir", .object(params))
  }

  public func fsRead(path: String, asText: Bool = false) async throws -> FileContent {
    var params: JSONObject = ["path": .string(path)]
    if asText { params["asText"] = .bool(true) }
    return try await call("fs.read", .object(params))
  }

  public func fsWrite(path: String, text: String, version: String? = nil) async throws -> HostFsWriteResult {
    var params: JSONObject = ["path": .string(path), "text": .string(text)]
    if let version { params["version"] = .string(version) }
    return try await call("fs.write", .object(params))
  }

  public func fsMkdir(path: String) async throws {
    try await send("fs.mkdir", ["path": .string(path)])
  }

  public func fsRename(from: String, to: String) async throws {
    try await send("fs.rename", ["from": .string(from), "to": .string(to)])
  }

  public func fsDelete(paths: [String], permanently: Bool = false) async throws {
    try await send(
      "fs.delete",
      ["paths": .array(paths.map(JSONValue.string)), "permanently": .bool(permanently)])
  }

  /// Puts a file at `path` inside one of the host's projects, whose folders must be there already.
  /// Refused with `conflict` when something has that name, unless it may take its place.
  public func sendFile(project: String, path: String, bytes: Data, replace: Bool = false) async throws {
    try await send(
      "files.upload",
      [
        "projectPath": .string(project), "path": .string(path), "source": ["bytes": .bytes(bytes)],
        "replace": .bool(replace),
      ])
  }
}
