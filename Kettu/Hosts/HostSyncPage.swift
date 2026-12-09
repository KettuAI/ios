import KettuKit
import SwiftUI

/// Remote management of a host's E2EE Cloud Sync (`sync.*` / `sync.changed`).
struct HostSyncPage: View {
  let host: HostModel
  @State private var busy = false
  @State private var error: String?

  private var admin: HostAdminModel { host.admin }

  private static let coreDomainLabels: [(key: String, title: LocalizedStringKey)] = [
    ("settings", "Settings & preferences"),
    ("themes", "Themes"),
    ("skills", "Skills"),
    ("mcp", "MCP servers"),
    ("workflows", "Workflows"),
    ("commands-roles", "Slash commands & roles"),
    ("plugins", "Plugins"),
    ("memory", "Memory (global, project & bot)"),
    ("secrets", "Credentials vault (E2EE)"),
    ("hosts-network", "Hosts & relay preferences"),
    ("tasks-board", "Projects & scripts metadata"),
    ("client-prefs", "Cross-platform UI preferences"),
  ]

  private static let optionalDomainLabels: [(key: String, title: LocalizedStringKey)] = [
    ("botPersonas", "Bot personas"),
    ("routines", "Routines templates"),
    ("sshBookmarks", "SSH server bookmarks"),
    ("modelProviders", "Model providers"),
  ]

  var body: some View {
    Form {
      if let state = admin.syncState {
        statusSection(state)
        backendSection(state)
        trustSection(state)
        if state.keyInitialized {
          coreDomainsSection(state)
          optionalDomainsSection(state)
        }
      } else {
        Section { LoadingRow(host: host) }
      }
    }
    .formPage(Text("Cloud & Sync"), computer: host, density: .compact)
    .refreshable { await admin.refreshSync() }
    .task { await admin.refreshSync() }
    .failureAlert($error)
  }

  @ViewBuilder private func statusSection(_ state: HostConfigSyncState) -> some View {
    Section {
      if state.keyInitialized {
        Toggle(
          isOn: Binding(
            get: { state.enabled },
            set: { next in run { try await admin.setSyncEnabled(next) } }
          )
        ) {
          VStack(alignment: .leading, spacing: 2) {
            Text("E2EE Cloud Sync")
            Text(verbatim: statusSummary(state))
              .font(Typography.facts)
              .foregroundStyle(state.status == "error" ? Palette.danger : Palette.ink3)
          }
        }
        .disabled(busy)

        Button {
          run { try await admin.syncNow() }
        } label: {
          HStack {
            Label("Sync now", image: .refresh)
            Spacer()
            if busy || state.status == "syncing" { ProgressView().controlSize(.small) }
          }
        }
        .disabled(busy || state.status == "syncing")
      } else {
        VStack(alignment: .leading, spacing: 6) {
          Text("Master key not initialized on \(host.displayName)").font(.headline)
          Text(
            "Initialize E2EE Cloud Sync on \(host.displayName) (desktop Settings or `kettu sync init`), or transfer the key from an online paired computer."
          )
          .font(Typography.facts)
          .foregroundStyle(Palette.ink3)
        }
        if !state.onlinePeers.isEmpty {
          Button {
            run { try await admin.requestSyncKeyHandoff() }
          } label: {
            Label("Transfer key from paired computer", image: .key)
          }
          .disabled(busy)
        }
      }

      LabeledContent {
        Text(verbatim: quotaText(state)).monospacedDigit()
      } label: {
        Text("Storage")
      }

      if let fp = state.keyFingerprint {
        LabeledContent {
          Text(verbatim: "kt-\(fp.prefix(8))")
            .font(Typography.mono(13))
            .foregroundStyle(Palette.ink2)
        } label: {
          Text("Key fingerprint")
        }
      }
    } footer: {
      FormFootnoteMark {
        Text(
          "End-to-end encrypted across Free (1 GB), Pro (20 GB), self-hosted kettu-relay, or storage plugins. Keys never leave your devices."
        )
      }
    }
  }

  @ViewBuilder private func backendSection(_ state: HostConfigSyncState) -> some View {
    Section {
      if state.availableBackends.count > 1 {
        Picker(
          "Storage backend",
          selection: Binding(
            get: { state.backendId },
            set: { next in run { try await admin.setSyncBackend(next) } }
          )
        ) {
          ForEach(state.availableBackends) { backend in
            Text(verbatim: backend.name).tag(backend.id)
          }
        }
        .disabled(busy)
      } else if let current = state.availableBackends.first {
        LabeledContent("Storage backend", value: current.name)
      }
    } header: {
      Text("Backend")
    }
  }

  @ViewBuilder private func trustSection(_ state: HostConfigSyncState) -> some View {
    Section {
      Toggle(
        isOn: Binding(
          get: { state.effectiveAutoTrustHandoff },
          set: { next in run { try await admin.setSyncAutoTrustHandoff(next) } }
        )
      ) {
        VStack(alignment: .leading, spacing: 2) {
          Text("Auto-trust paired key handoff")
          Text("Automatically approve sync master key transfers to already-paired devices over Noise.")
            .font(Typography.facts)
            .foregroundStyle(Palette.ink3)
        }
      }
      .disabled(busy)

      Toggle(
        isOn: Binding(
          get: { state.effectiveRequireExecutableGate },
          set: { next in run { try await admin.setSyncRequireExecutableGate(next) } }
        )
      ) {
        VStack(alignment: .leading, spacing: 2) {
          Text("Require approval for executable items")
          Text("Hold newly synced stdio MCP servers, script plugins, and workflows until reviewed.")
            .font(Typography.facts)
            .foregroundStyle(Palette.ink3)
        }
      }
      .disabled(busy)
    } header: {
      Text("Paired device trust")
    }
  }

  @ViewBuilder private func coreDomainsSection(_ state: HostConfigSyncState) -> some View {
    Section {
      ForEach(Self.coreDomainLabels, id: \.key) { item in
        Toggle(
          item.title,
          isOn: Binding(
            get: { state.coreDomains[item.key] ?? true },
            set: { next in run { try await admin.setSyncDomain(item.key, enabled: next) } }
          )
        )
        .disabled(busy)
      }
    } header: {
      Text("Synced domains")
    }
  }

  @ViewBuilder private func optionalDomainsSection(_ state: HostConfigSyncState) -> some View {
    Section {
      ForEach(Self.optionalDomainLabels, id: \.key) { item in
        Toggle(
          item.title,
          isOn: Binding(
            get: { state.optionalDomains[item.key] ?? false },
            set: { next in run { try await admin.setSyncDomain(item.key, enabled: next) } }
          )
        )
        .disabled(busy)
      }
    } header: {
      Text("Optional domains")
    }
  }

  private func statusSummary(_ state: HostConfigSyncState) -> String {
    if let err = state.error, !err.isEmpty { return err }
    if state.status == "syncing" { return String(localized: "Syncing…") }
    if let last = state.lastSyncAt {
      let date = Date(timeIntervalSince1970: last / 1000)
      return String(localized: "Last synced \(date.formatted(date: .abbreviated, time: .shortened))")
    }
    return state.enabled ? String(localized: "Ready") : String(localized: "Paused")
  }

  private func quotaText(_ state: HostConfigSyncState) -> String {
    let used = FilePreview.bytes(state.usedBytes)
    if let quota = state.quotaBytes, quota > 0 {
      return "\(used) / \(FilePreview.bytes(quota))"
    }
    return used
  }

  private func run(_ action: @escaping () async throws -> Void) {
    busy = true
    Task {
      defer { busy = false }
      do {
        try await action()
      } catch {
        self.error = error.localizedDescription
      }
    }
  }
}
