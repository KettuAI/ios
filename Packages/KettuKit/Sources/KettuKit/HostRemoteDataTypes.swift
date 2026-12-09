import Foundation

// Remote port forwards (`forwards.*`), host file inbox (`inbox.status`), and E2EE Cloud Sync (`sync.*`)
// wire types & HostClient methods.

public struct RemoteInboxSettings: Codable, Hashable, Sendable {
  public var dir: String?
  public var requireConfirm: Bool
  public var minFreeBytes: Int

  public init(dir: String? = nil, requireConfirm: Bool = false, minFreeBytes: Int = 512 * 1024 * 1024) {
    self.dir = dir
    self.requireConfirm = requireConfirm
    self.minFreeBytes = minFreeBytes
  }
}

public struct ActiveUserForwardTunnel: Codable, Hashable, Sendable, Identifiable {
  public var tunnelId: String
  public var deviceId: String
  public var deviceName: String
  public var targetHost: String
  public var targetPort: Int
  public var openedAt: Double
  public var bytesIn: Int
  public var bytesOut: Int
  public var id: String { tunnelId }
}

public struct UserForwardsStatus: Codable, Hashable, Sendable {
  public var allowed: Bool
  public var allowLan: Bool?
  public var activeTunnels: [ActiveUserForwardTunnel]
}

public struct DiscoveredLoopbackPort: Codable, Hashable, Sendable, Identifiable {
  public var port: Int
  public var address: String
  public var process: String?
  public var label: String?
  public var id: String { "\(address):\(port)" }
}

public struct InboxRecentItem: Codable, Hashable, Sendable, Identifiable {
  public var transferId: String
  public var fileName: String
  public var sizeBytes: Int
  public var savedPath: String
  public var fromDeviceId: String
  public var fromDeviceName: String
  public var completedAt: Double
  public var id: String { transferId }
}

public struct HostInboxStatus: Codable, Hashable, Sendable {
  public var dir: String
  public var isDefaultDir: Bool
  public var requireConfirm: Bool
  public var minFreeBytes: Int
  public var availableBytes: Int?
  public var activeTransfers: Int
  public var recent: [InboxRecentItem]
}

// MARK: Host E2EE Cloud Sync (`sync.*`)

public struct HostSyncBackendOption: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var name: String
  public var kind: String
  public var pluginId: String?
  public var description: String?
  public var requiresPro: Bool
}

public struct HostSyncOnlinePeer: Codable, Hashable, Sendable, Identifiable {
  public var hostId: String
  public var name: String
  public var platform: String
  public var id: String { hostId }
}

public struct HostConfigSyncState: Codable, Hashable, Sendable {
  public var enabled: Bool
  public var status: String
  public var plan: String
  public var cloudOff: Bool
  public var keyInitialized: Bool
  public var keyFingerprint: String?
  public var lastSyncAt: Double?
  public var vaultGeneration: Int
  public var objectCount: Int
  public var syncedDomainCount: Int
  public var usedBytes: Int
  public var quotaBytes: Int?
  public var coreDomains: [String: Bool]
  public var optionalDomains: [String: Bool]
  public var backendId: String
  public var availableBackends: [HostSyncBackendOption]
  public var relayPushEnabled: Bool
  public var autoTrustPairedKeyHandoff: Bool?
  public var requireExecutableGate: Bool?
  public var onlinePeers: [HostSyncOnlinePeer]
  public var error: String?

  public var effectiveAutoTrustHandoff: Bool { autoTrustPairedKeyHandoff ?? true }
  public var effectiveRequireExecutableGate: Bool { requireExecutableGate ?? false }
}

extension HostClient {
  // MARK: Remote Port Forwards & Inbox

  public func forwardsStatus() async throws -> UserForwardsStatus {
    try await call("forwards.status")
  }

  public func disconnectAllForwards() async throws -> UserForwardsStatus {
    try await call("forwards.disconnectAll")
  }

  public func listLoopbackPorts() async throws -> [DiscoveredLoopbackPort] {
    try await call("forwards.listPorts")
  }

  public func inboxStatus() async throws -> HostInboxStatus {
    try await call("inbox.status")
  }

  // MARK: Remote Host Cloud Sync (`sync.*`)

  public func syncStatus() async throws -> HostConfigSyncState {
    try await call("sync.status")
  }

  public func syncNow() async throws -> HostConfigSyncState {
    try await call("sync.now")
  }

  public func setSyncEnabled(_ enabled: Bool) async throws -> HostConfigSyncState {
    try await call("sync.setEnabled", ["enabled": .bool(enabled)])
  }

  public func setSyncDomain(_ domain: String, enabled: Bool) async throws -> HostConfigSyncState {
    try await call("sync.setDomain", ["domain": .string(domain), "enabled": .bool(enabled)])
  }

  public func setSyncAutoTrustHandoff(_ enabled: Bool) async throws -> HostConfigSyncState {
    try await call("sync.setAutoTrustHandoff", ["enabled": .bool(enabled)])
  }

  public func setSyncRequireExecutableGate(_ enabled: Bool) async throws -> HostConfigSyncState {
    try await call("sync.setRequireExecutableGate", ["enabled": .bool(enabled)])
  }

  public func setSyncBackend(_ backendId: String) async throws -> HostConfigSyncState {
    try await call("sync.setBackend", ["backendId": .string(backendId)])
  }

  public func requestSyncKeyHandoff(targetHostId: String? = nil) async throws -> HostConfigSyncState {
    var params: JSONObject = [:]
    if let targetHostId { params["targetHostId"] = .string(targetHostId) }
    return try await call("sync.handoff", .object(params))
  }
}
