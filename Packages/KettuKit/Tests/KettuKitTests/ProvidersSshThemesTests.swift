import Foundation
import Synchronization
import Testing

@testable import KettuKit

private final class StubChannel: HostChannel {
  private let results: [String: JSONValue]
  private let asked = Mutex<[(String, JSONValue)]>([])

  init(_ results: [String: JSONValue] = [:]) {
    self.results = results
  }

  var requests: [(method: String, params: JSONValue)] { asked.withLock { $0.map { ($0.0, $0.1) } } }

  func request(_ method: String, _ params: JSONValue) async throws -> JSONValue {
    asked.withLock { $0.append((method, params)) }
    return results[method] ?? .null
  }

  func messages() -> AsyncStream<ChannelMessage> { AsyncStream { $0.finish() } }
}

@Suite struct ModelProvidersProtocolTests {
  @Test func decodesProviderListAndPresetsAndFormatsCurrency() async throws {
    let providerJSON: JSONValue = [
      "id": "prov_deepseek",
      "name": "DeepSeek",
      "icon": "deepseek",
      "kind": "preset",
      "presetId": "deepseek",
      "followPresetUpdates": true,
      "isLocal": false,
      "endpoints": [
        "anthropic": "https://api.deepseek.com/anthropic",
        "chat": "https://api.deepseek.com/v1",
      ],
      "authKind": "bearer",
      "headers": [:],
      "key": ["set": true, "last4": "a9f2"],
      "currency": "CNY",
      "balance": [
        "total": 82.4,
        "currency": "CNY",
        "parts": [
          ["kind": "topped_up", "label": "Recharge", "amount": 70.0, "currency": "CNY"],
          ["kind": "granted", "label": "Bonus", "amount": 12.4, "currency": "CNY"],
        ],
        "fetchedAt": 1_762_000_000_000,
      ],
      "status": ["state": "connected", "checkedAt": 1_762_000_000_000, "latencyMs": 142.3],
      "models": [
        [
          "id": "deepseek-chat",
          "name": "DeepSeek V3.2",
          "contextWindow": 128_000,
          "reasoning": false,
          "price": ["currency": "CNY", "input": 2, "output": 3],
          "enabled": true,
          "recommended": true,
          "source": "preset",
        ],
        [
          "id": "deepseek-reasoner",
          "contextWindow": nil,
          "price": nil,
          "enabled": false,
          "source": "synced",
        ],
      ],
      "createdAt": 1_761_000_000_000,
      "updatedAt": 1_762_000_000_000,
    ]
    let channel = StubChannel([
      "providers.list": [providerJSON],
      "providers.presets": [
        "sequence": 12,
        "updatedAt": "2026-04-01",
        "pricesAsOf": "2026-04-01",
        "source": "bundled",
        "presets": [
          [
            "id": "deepseek",
            "name": "DeepSeek",
            "icon": "deepseek",
            "category": "official",
            "currency": "CNY",
            "endpoints": ["chat": "https://api.deepseek.com/v1"],
            "authKind": "bearer",
            "models": [["id": "deepseek-chat", "contextWindow": 128_000, "recommended": true]],
          ]
        ],
      ],
      "providers.test": [
        "outcome": "ok",
        "isLocal": false,
        "latencyMs": 118.4,
        "models": [["id": "deepseek-chat", "contextWindow": 128_000]],
      ],
      "providers.discover": [
        [
          "id": "disc_1",
          "agentId": "claude-code",
          "harnessId": "claude-code",
          "sourceFile": "/Users/a/.claude/settings.json",
          "sourceFileName": "settings.json",
          "protocol": "anthropic",
          "baseUrl": "https://openrouter.ai/api",
          "hostLabel": "openrouter.ai",
          "endpointField": "ANTHROPIC_BASE_URL",
          "authKind": "bearer",
          "keyFound": true,
          "keyLast4": "1234",
          "isLocal": false,
          "matchedPresetId": "openrouter",
          "matchedPresetName": "OpenRouter",
        ]
      ],
      "agentProviders.listAll": [
        "claude-code": ["bindings": [["providerId": "prov_deepseek", "mainModel": "deepseek-chat"]]]
      ],
    ])
    let client = HostClient(channel: channel)

    let providers = try await client.listProviders()
    #expect(providers.count == 1)
    let first = try #require(providers.first)
    #expect(first.id == "prov_deepseek")
    #expect(first.endpoints.availableProtocols == [.anthropic, .chat])
    #expect(first.endpoints.primaryHost == "api.deepseek.com")
    #expect(first.status.latencyMs == 142)
    #expect(first.models.count == 2)
    #expect(first.models[0].contextWindow == 128_000)
    #expect(first.models[1].contextWindow == nil)
    #expect(ProviderFormat.balance(first.balance) == "¥82.40")
    #expect(ProviderFormat.contextTokens(128_000) == "128K")
    #expect(ProviderFormat.contextTokens(1_000_000) == "1M")

    let presets = try await client.providerPresets()
    #expect(presets.presets.count == 1)
    #expect(presets.presets[0].category == .official)

    let test = try await client.testProvider(ProviderTestInput(providerId: "prov_deepseek"))
    #expect(test.outcome == .ok)
    #expect(test.latencyMs == 118)
    #expect(test.models.map(\.id) == ["deepseek-chat"])

    let discovered = try await client.discoverConfigProviders()
    #expect(discovered.count == 1)
    #expect(discovered[0].protocolKind == .anthropic)
    #expect(discovered[0].matchedPresetName == "OpenRouter")

    let bindings = try await client.listAllAgentProviders()
    #expect(bindings["claude-code"]?.bindings.first?.providerId == "prov_deepseek")
  }

  @Test func sendsCreateUpdateKeyAndSyncPayloads() async throws {
    let updatedProvider: JSONValue = [
      "id": "p1",
      "name": "Custom",
      "key": ["set": true, "last4": "9999"],
    ]
    let clearedProvider: JSONValue = [
      "id": "p1",
      "name": "Custom",
      "key": ["set": false],
    ]
    let channel = StubChannel([
      "providers.setKey": updatedProvider,
      "providers.clearKey": clearedProvider,
      "providers.syncModels": [
        "providerId": "p1",
        "upstreamCount": 5,
        "added": [["id": "m2"]],
        "missing": ["m0"],
        "unchanged": ["m1"],
      ],
    ])
    let client = HostClient(channel: channel)
    let updated = try await client.setProviderApiKey("p1", apiKey: "sk-test-9999")
    #expect(updated.key.set == true)
    #expect(updated.key.last4 == "9999")
    let cleared = try await client.clearProviderApiKey("p1")
    #expect(cleared.key.set == false)
    let sync = try await client.syncProviderModels("p1")
    #expect(sync.added.map(\.id) == ["m2"])
    #expect(sync.missing == ["m0"])
    #expect(channel.requests.map(\.method) == ["providers.setKey", "providers.clearKey", "providers.syncModels"])
  }
}

@Suite struct SshVaultProtocolTests {
  @Test func decodesFullVaultProbeAuditAndForwards() async throws {
    let channel = StubChannel([
      "sshVault.get": [
        "enabled": true,
        "plainTextSecrets": false,
        "servers": [
          [
            "id": "srv_prod",
            "alias": "prod-api-01",
            "host": "10.0.1.24",
            "port": 2222,
            "username": "deploy",
            "groups": ["prod", "api"],
            "tier": "production",
            "note": "Primary API",
            "jumpServerId": "srv_bastion",
            "credentialId": "cred_1",
            "hostKey": [
              "algorithm": "ssh-ed25519",
              "fingerprint": "SHA256:abcdef123456",
              "verifiedAt": 1_762_000_000_000,
            ],
            "updatedAt": 1_762_000_000_000,
          ]
        ],
        "credentials": [
          [
            "id": "cred_1",
            "name": "deploy-ed25519",
            "authType": "managed_key",
            "keyAlgorithm": "ssh-ed25519",
            "keyFingerprint": "SHA256:key9876",
            "hasPassphrase": true,
            "updatedAt": 1_762_000_000_000,
          ]
        ],
      ],
      "ssh.probeServers": [
        [
          "serverId": "srv_prod",
          "alias": "prod-api-01",
          "host": "10.0.1.24",
          "port": 2222,
          "username": "deploy",
          "status": "mismatch",
          "algorithm": "ssh-ed25519",
          "fingerprint": "SHA256:NEWKEY",
          "expectedAlgorithm": "ssh-ed25519",
          "expectedFingerprint": "SHA256:abcdef123456",
          "latencyMs": 32.8,
        ]
      ],
      "sshVault.queryAudit": [
        [
          "id": "aud_1",
          "timestamp": 1_762_000_100_000,
          "hostName": "Mac Studio",
          "sessionId": "sess_1",
          "agentName": "Claude Code",
          "action": "exec",
          "servers": ["prod-api-01"],
          "tier": "production",
          "command": "systemctl status api",
          "summary": "Ran command",
          "exitCodes": ["prod-api-01": 0],
          "ok": true,
        ]
      ],
      "sshVault.exportAudit": "{\"id\":\"aud_1\"}\n",
      "ssh.listForwards": [
        [
          "id": "fwd_1",
          "sessionId": "sess_1",
          "serverId": "srv_prod",
          "serverAlias": "prod-api-01",
          "remoteHost": "127.0.0.1",
          "remotePort": 5432,
          "localHost": "127.0.0.1",
          "localPort": 15432,
          "previewUrl": "http://127.0.0.1:15432",
          "createdAt": 1_762_000_200_000,
        ]
      ],
    ])
    let client = HostClient(channel: channel)

    let snapshot = try await client.sshVaultDetails()
    #expect(snapshot.enabled == true)
    #expect(snapshot.activeServers.count == 1)
    #expect(snapshot.activeServers[0].endpoint == "deploy@10.0.1.24:2222")
    #expect(snapshot.activeServers[0].tier == .production)
    #expect(snapshot.activeCredentials.count == 1)
    #expect(snapshot.activeCredentials[0].authType == .managedKey)

    let probes = try await client.probeSshServers(["srv_prod"])
    #expect(probes.count == 1)
    #expect(probes[0].status == .mismatch)
    #expect(probes[0].latencyMs == 33)
    #expect(probes[0].expectedFingerprint == "SHA256:abcdef123456")

    let audit = try await client.querySshAudit(SshAuditQuery(action: .exec, limit: 50))
    #expect(audit.count == 1)
    #expect(audit[0].action == .exec)
    #expect(audit[0].command == "systemctl status api")

    let jsonl = try await client.exportSshAudit()
    #expect(jsonl.contains("aud_1"))

    let forwards = try await client.listSshForwards()
    #expect(forwards.count == 1)
    #expect(forwards[0].localPort == 15432)
  }

  @Test func encodesUpsertInputsWithNullOptionals() {
    let server = SshServerUpsertInput(
      alias: "staging", host: "192.168.1.5", port: 22, username: "ubuntu", tier: .standard)
    let json = server.json
    #expect(json["alias"] == .string("staging"))
    #expect(json["jumpServerId"] == .null)
    #expect(json["credentialId"] == .null)

    let cred = SshCredentialUpsertInput(
      name: "1Pass", authType: .sshAgent, agentProvider: .onePassword, agentSocketPath: "/tmp/agent.sock")
    let credJson = cred.json
    #expect(credJson["authType"] == .string("ssh_agent"))
    #expect(credJson["agentProvider"] == .string("1password"))
  }
}

@Suite struct ThemesProtocolAndColorTests {
  @Test func decodesThemesAndCatalogAndResolvesFallbacks() async throws {
    let channel = StubChannel([
      "themes.get": [
        "installed": [
          [
            "id": "nord",
            "catalog": "nord",
            "theme": [
              "name": "Nord",
              "author": "Arctic Ice Studio",
              "version": "1.0.0",
              "light": [
                "colors": [
                  "bg-app": "#eceff4",
                  "bg-surface": "#e5e9f0",
                  "border-default": "#d8dee9",
                  "attention": "#5e81ac",
                  "text-primary": "#2e3440",
                ]
              ],
              "dark": [
                "colors": [
                  "bg-app": "#2e3440",
                  "bg-surface": "#3b4252",
                  "attention": "#88c0d0",
                  "text-primary": "#eceff4",
                ]
              ],
            ],
            "ignored": [],
          ]
        ],
        "failed": [],
      ],
      "themes.catalog": [
        "status": "ok",
        "themes": [
          [
            "id": "catppuccin",
            "name": "Catppuccin",
            "author": "Catppuccin",
            "version": "2.0.0",
            "license": "MIT",
            "preview": [
              "light": ["bg-app": "#eff1f5", "attention": "#fe640b"],
              "dark": ["bg-app": "#1e1e2e", "attention": "#fab387"],
            ],
            "action": "install",
          ]
        ],
      ],
      "themes.installCatalog": [
        "status": "installed",
        "id": "catppuccin",
        "ignored": [],
      ],
    ])
    let client = HostClient(channel: channel)

    let themes = try await client.hostThemes()
    #expect(themes.installed.count == 1)
    let nord = try #require(themes.installed.first)
    let resolvedLight = nord.theme.light.resolvedColors()
    #expect(resolvedLight["bg-raised"] == "#e5e9f0")
    #expect(resolvedLight["track"] == "#d8dee9")
    #expect(resolvedLight["control-on"] == "#5e81ac")
    #expect(resolvedLight["switch-on"] == "#5e81ac")
    #expect(resolvedLight["code-inline"] == "#2e3440")

    let catalog = try await client.themeCatalog(refresh: true)
    #expect(catalog.isOK)
    #expect(catalog.themes.count == 1)
    #expect(catalog.themes[0].id == "catppuccin")

    let install = try await client.installCatalogTheme(id: "catppuccin")
    #expect(install.status == "installed")
    #expect(install.id == "catppuccin")
  }

  @Test func parsesCssColorsAcrossFormats() throws {
    let hex6 = try #require(ThemeColorRGBA.parse("#E85D04"))
    #expect(abs(hex6.r - 0xE8 / 255.0) < 0.001)
    #expect(abs(hex6.g - 0x5D / 255.0) < 0.001)
    #expect(abs(hex6.b - 0x04 / 255.0) < 0.001)
    #expect(hex6.a == 1)

    let hex3 = try #require(ThemeColorRGBA.parse("#0f8"))
    #expect(hex3.r == 0)
    #expect(hex3.g == 1)
    #expect(abs(hex3.b - 0x88 / 255.0) < 0.001)

    let hex8 = try #require(ThemeColorRGBA.parse("#ff000080"))
    #expect(hex8.r == 1)
    #expect(abs(hex8.a - 0x80 / 255.0) < 0.001)

    let rgba = try #require(ThemeColorRGBA.parse("rgba(255, 128, 0, 0.5)"))
    #expect(rgba.r == 1)
    #expect(abs(rgba.g - 128.0 / 255.0) < 0.001)
    #expect(rgba.a == 0.5)

    let rgbSlash = try #require(ThemeColorRGBA.parse("rgb(100% 0% 50% / 25%)"))
    #expect(rgbSlash.r == 1)
    #expect(rgbSlash.g == 0)
    #expect(abs(rgbSlash.b - 0.5) < 0.001)
    #expect(abs(rgbSlash.a - 0.25) < 0.001)

    let hsl = try #require(ThemeColorRGBA.parse("hsl(120deg 100% 50%)"))
    #expect(hsl.r < 0.01)
    #expect(hsl.g > 0.99)
    #expect(hsl.b < 0.01)

    let oklch = try #require(ThemeColorRGBA.parse("oklch(0.65 0.15 50)"))
    #expect(oklch.r > oklch.b)
    #expect(oklch.a == 1)

    let transparent = try #require(ThemeColorRGBA.parse("transparent"))
    #expect(transparent.a == 0)

    #expect(ThemeColorRGBA.parse("not-a-color") == nil)
    #expect(ThemeColorRGBA.parse("#12345") == nil)
  }
}

@Suite struct ExtendedAdminAndSyncTests {
  @Test func decodesSyncStateWithAndWithoutPendingApprovals() throws {
    let minimal: JSONValue = [
      "enabled": true,
      "status": "idle",
      "plan": "pro",
      "cloudOff": false,
      "keyInitialized": true,
      "vaultGeneration": 2,
      "objectCount": 40,
      "syncedDomainCount": 12,
      "usedBytes": 1024,
      "coreDomains": ["settings": true],
      "optionalDomains": ["routines": false],
      "backendId": "official",
      "availableBackends": [],
      "relayPushEnabled": true,
      "onlinePeers": [],
    ]
    let decodedMinimal = try minimal.decode(as: HostConfigSyncState.self)
    #expect(decodedMinimal.pendingApprovals.isEmpty)
    #expect(decodedMinimal.conflicts.isEmpty)
    #expect(decodedMinimal.handoff == nil)
    #expect(decodedMinimal.pendingAttentionCount == 0)

    let withPending: JSONValue = [
      "enabled": true,
      "status": "idle",
      "plan": "pro",
      "cloudOff": false,
      "keyInitialized": true,
      "vaultGeneration": 2,
      "objectCount": 40,
      "syncedDomainCount": 12,
      "usedBytes": 1024,
      "coreDomains": ["settings": true],
      "optionalDomains": ["routines": false],
      "backendId": "official",
      "availableBackends": [],
      "relayPushEnabled": true,
      "onlinePeers": [],
      "pendingApprovals": [
        [
          "id": "gate_1",
          "kind": "mcp_server",
          "domain": "mcp",
          "itemId": "mcp-postgres",
          "summary": "postgres",
          "command": "npx",
          "args": ["-y", "@modelcontextprotocol/server-postgres"],
          "checksum": "abc",
          "status": "pending",
          "createdAt": 1000,
          "updatedAt": 1000,
        ]
      ],
      "conflicts": [
        [
          "id": "conf_1",
          "domain": "memory",
          "itemId": "m1",
          "title": "deploy-rules.md",
          "detectedAt": 1000,
          "localUpdatedAt": 1000,
          "remoteUpdatedAt": 1001,
          "localDeviceName": "Mac Studio",
          "remoteDeviceName": "MacBook Air",
          "localPreview": "a",
          "remotePreview": "b",
        ]
      ],
      "handoff": [
        "requestId": "req_1",
        "direction": "incoming",
        "peerDeviceId": "dev_2",
        "peerDeviceName": "MacBook Air",
        "viaLabel": "Official relay · Tokyo",
        "sasCode": "482 917",
        "createdAt": 1000,
        "expiresAt": 9999,
        "status": "pending",
      ],
    ]
    let decodedPending = try withPending.decode(as: HostConfigSyncState.self)
    #expect(decodedPending.activePendingApprovals.count == 1)
    #expect(decodedPending.activePendingApprovals[0].fullCommandLine == "npx -y @modelcontextprotocol/server-postgres")
    #expect(decodedPending.conflicts.count == 1)
    #expect(decodedPending.activeHandoff?.sasCode == "482 917")
    #expect(decodedPending.pendingAttentionCount == 3)
  }

  @Test func encodesExtendedHostSettingsPatchFields() {
    let patch = HostSettingsPatch()
      .defaultAgent("claude-code")
      .directWeb(true)
      .preventSleep("ac")
      .relayRegions(["tokyo", "singapore"])
    #expect(patch.json["general"]?["defaultAgent"] == .string("claude-code"))
    #expect(patch.json["remote"]?["direct"]?["web"] == .bool(true))
    #expect(patch.json["remote"]?["preventSleep"] == .string("ac"))
    #expect(patch.json["remote"]?["relayRegions"] == .array([.string("tokyo"), .string("singapore")]))
  }
}
