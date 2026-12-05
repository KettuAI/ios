import KettuKit
import SwiftUI
import UniformTypeIdentifiers

// MARK: - Bot 面板 · Space 标签页（Notes / From you / Temp 三分区）

struct BotSpaceView: View {
  let host: HostModel
  let bot: BotView

  @State private var space: BotSpaceList?
  @State private var loading = false
  @State private var importingFile = false
  @State private var uploading = false
  @State private var cleaningTemp = false
  @State private var previewEntry: BotWorkspaceEntry?
  @State private var failure: String?

  private var online: Bool { host.state.isConnected }

  var body: some View {
    List {
      if let space {
        // 概览路径条
        Section {
          HStack(spacing: 10) {
            Image(icon: .folderOpen).font(Typography.icon(18)).foregroundStyle(Palette.primaryInk)
            VStack(alignment: .leading, spacing: 2) {
              Text("\(space.totalFileCount) items · \(BotV2Labels.byteSizeText(space.totalBytes))")
                .font(Typography.scaled(14, .semibold, relativeTo: .callout))
                .foregroundStyle(Palette.ink)
              if !space.displayPath.isEmpty {
                Text(verbatim: space.displayPath)
                  .font(Typography.mono(11.5, relativeTo: .caption2))
                  .foregroundStyle(Palette.ink3)
                  .lineLimit(1)
                  .truncationMode(.middle)
              }
            }
            Spacer()
            Button {
              importingFile = true
            } label: {
              if uploading {
                DotMatrix(phase: .chase, size: 14, tint: Palette.primaryInk)
              } else {
                Label("Add file", image: .upload)
                  .font(Typography.scaled(12.5, .semibold, relativeTo: .caption))
              }
            }
            .buttonStyle(.secondary(.regular))
            .disabled(!online || uploading)
          }
          .padding(.vertical, 2)
        }

        // 1. Notes
        Section {
          if space.notes.isEmpty {
            Text("Notes and markdown files \(bot.name) keeps appear here.")
              .font(Typography.scaled(13, relativeTo: .footnote))
              .foregroundStyle(Palette.ink3)
          } else {
            ForEach(space.notes) { entry in fileRow(entry) }
          }
        } header: {
          Text("Notes (\(space.notes.count))")
        }

        // 2. From you (inbox)
        Section {
          if space.inbox.isEmpty {
            Text("Drop specs, CSVs, or docs here for \(bot.name) to reference anytime.")
              .font(Typography.scaled(13, relativeTo: .footnote))
              .foregroundStyle(Palette.ink3)
          } else {
            ForEach(space.inbox) { entry in fileRow(entry) }
          }
        } header: {
          Text("From you (\(space.inbox.count))")
        }

        // 3. Temp (auto-cleaned after 7 days)
        Section {
          if space.temp.isEmpty {
            Text("No temporary scratch files.")
              .font(Typography.scaled(13, relativeTo: .footnote))
              .foregroundStyle(Palette.ink3)
          } else {
            ForEach(space.temp) { entry in fileRow(entry) }
            Button(role: .destructive) {
              cleanTemp()
            } label: {
              HStack {
                Image(icon: .trash)
                Text(cleaningTemp ? "Cleaning…" : "Clean temporary files")
              }
            }
            .disabled(!online || cleaningTemp)
          }
        } header: {
          Text("Temporary · kept 7 days (\(space.temp.count))")
        }
      } else if loading {
        HStack {
          Spacer()
          DotMatrix(phase: .chase, size: 18, tint: Palette.ink3)
          Spacer()
        }
        .padding(.vertical, 32)
        .listRowBackground(Color.clear)
      } else {
        ContentUnavailableView(
          "Bot space unavailable",
          image: .folder,
          description: Text(online ? "Pull down to reload." : "\(host.displayName) is offline.")
        )
        .listRowBackground(Color.clear)
      }
    }
    .listStyle(.insetGrouped)
    .scrollContentBackground(.hidden)
    .background(Palette.app)
    .fileImporter(isPresented: $importingFile, allowedContentTypes: [.item]) { result in
      handleFileImport(result)
    }
    .navigationDestination(item: $previewEntry) { entry in
      BotSpaceFilePreview(host: host, bot: bot, entry: entry)
    }
    .task(id: "\(host.id)/\(bot.id)/\(online)") {
      await loadSpace()
    }
    .refreshable {
      await loadSpace()
    }
    .failureAlert($failure)
  }

  private func fileRow(_ entry: BotWorkspaceEntry) -> some View {
    Button {
      previewEntry = entry
    } label: {
      HStack(spacing: 10) {
        Image(icon: entry.kind == .folder ? .folder : .file)
          .font(Typography.icon(17))
          .foregroundStyle(entry.kind == .folder ? Palette.primaryInk : Palette.iconInk)
        VStack(alignment: .leading, spacing: 2) {
          Text(verbatim: entry.name)
            .font(Typography.scaled(14.5, .medium, relativeTo: .callout))
            .foregroundStyle(Palette.ink)
            .lineLimit(1)
          HStack(spacing: 6) {
            if entry.kind == .folder, let count = entry.itemCount {
              Text("\(count) items")
            } else {
              Text(verbatim: BotV2Labels.byteSizeText(entry.size))
            }
            if entry.updatedAt > 0 {
              Text(verbatim: "· \(BotV2Labels.relativeTime(entry.updatedAt))")
            }
          }
          .font(Typography.scaled(12, relativeTo: .caption))
          .foregroundStyle(Palette.ink3)
        }
        Spacer()
        Image(icon: .chevronRight).font(Typography.icon(11.5)).foregroundStyle(.tertiary)
      }
      .padding(.vertical, 2)
    }
    .buttonStyle(.plain)
  }

  private func loadSpace() async {
    guard online else { return }
    loading = space == nil
    defer { loading = false }
    do {
      space = try await host.botSpaceList(bot.id)
    } catch {
      failure = host.words(for: error)
    }
  }

  private func handleFileImport(_ result: Result<URL, any Error>) {
    switch result {
    case .failure(let err):
      failure = err.localizedDescription
    case .success(let url):
      uploading = true
      Task {
        defer { uploading = false }
        let accessed = url.startAccessingSecurityScopedResource()
        defer { if accessed { url.stopAccessingSecurityScopedResource() } }
        do {
          let data = try Data(contentsOf: url)
          _ = try await host.botSpaceAdd(botId: bot.id, name: url.lastPathComponent, bytes: data)
          await loadSpace()
        } catch {
          failure = host.words(for: error)
        }
      }
    }
  }

  private func cleanTemp() {
    cleaningTemp = true
    Task {
      defer { cleaningTemp = false }
      do {
        _ = try await host.botWorkspaceClean(bot.id, path: "tmp")
        await loadSpace()
      } catch {
        failure = host.words(for: error)
      }
    }
  }
}

/// Bot 空间单文件只读预览与分享页。
struct BotSpaceFilePreview: View {
  let host: HostModel
  let bot: BotView
  let entry: BotWorkspaceEntry

  @State private var fileContent: BotWorkspaceFileContent?
  @State private var loading = false
  @State private var failure: String?

  var body: some View {
    Group {
      if loading {
        DotMatrix(phase: .chase, size: 18, tint: Palette.ink3)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      } else if let fileContent {
        if fileContent.binary {
          ContentUnavailableView(
            "Binary file",
            image: .file,
            description: Text(
              "\(entry.name) (\(BotV2Labels.byteSizeText(fileContent.size))) cannot be previewed as text.")
          )
        } else {
          ScrollView {
            VStack(alignment: .leading, spacing: 10) {
              if fileContent.truncated {
                Text("Showing the first portion of this large file.")
                  .font(Typography.scaled(12, relativeTo: .caption))
                  .foregroundStyle(Palette.warning)
              }
              Text(verbatim: fileContent.content)
                .font(Typography.mono(13, relativeTo: .footnote))
                .foregroundStyle(Palette.ink)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(16)
          }
        }
      } else {
        ContentUnavailableView("Couldn't read file", image: .alert)
      }
    }
    .background(Palette.app)
    .navigationTitle(entry.name)
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      if let text = fileContent?.content, !(fileContent?.binary ?? true) {
        ToolbarItem(placement: .topBarTrailing) {
          ShareLink(item: text, subject: Text(entry.name)) {
            Image(icon: .share)
          }
        }
      }
    }
    .task {
      loading = true
      defer { loading = false }
      do {
        fileContent = try await host.botWorkspaceRead(bot.id, path: entry.path)
      } catch {
        failure = host.words(for: error)
      }
    }
    .failureAlert($failure)
  }
}

// MARK: - Bot 全量工作记录（Work record）

struct BotWorkRecordView: View {
  enum SourceFilter: String, CaseIterable {
    case all, chat, channel, webhook, routine, handoff

    var title: String {
      switch self {
      case .all: String(localized: "All sources")
      case .chat: String(localized: "Chat")
      case .channel: String(localized: "Channels")
      case .webhook: String(localized: "Webhooks")
      case .routine: String(localized: "Routines")
      case .handoff: String(localized: "Handoffs")
      }
    }
  }

  enum ResultFilter: String, CaseIterable {
    case all, done, failed, active

    var title: String {
      switch self {
      case .all: String(localized: "All results")
      case .done: String(localized: "Done")
      case .failed: String(localized: "Failed")
      case .active: String(localized: "Active")
      }
    }
  }

  let host: HostModel
  let bot: BotView

  @State private var query = ""
  @State private var sourceFilter: SourceFilter = .all
  @State private var resultFilter: ResultFilter = .all
  @State private var selectedRequest: BotRequest?

  private var grouped: (rows: [BotRequest], earlier: [String: [BotRequest]]) {
    let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    let raw = host.requests(forBot: bot.id).sorted { $0.createdAt > $1.createdAt }
    let folded = BotRequest.groupedAttempts(raw)
    let filtered = folded.rows.filter { req in
      if !trimmed.isEmpty {
        let hit =
          req.title.lowercased().contains(trimmed)
          || req.projectName.lowercased().contains(trimmed)
          || (req.summary?.lowercased().contains(trimmed) ?? false)
        if !hit { return false }
      }
      switch sourceFilter {
      case .all: break
      case .chat: if req.source.kind != .main && req.source.kind != .mention { return false }
      case .channel: if req.source.kind != .channel { return false }
      case .webhook: if req.source.kind != .webhook { return false }
      case .routine: if req.source.kind != .routine { return false }
      case .handoff: if req.source.kind != .handoff { return false }
      }
      switch resultFilter {
      case .all: break
      case .done: if req.status != .delivered { return false }
      case .failed: if req.status != .failed && req.status != .expired && req.status != .cancelled { return false }
      case .active: if req.status.isTerminal { return false }
      }
      return true
    }
    return (filtered, folded.earlier)
  }

  var body: some View {
    let data = grouped
    List {
      Section {
        HStack(spacing: 8) {
          Menu {
            ForEach(SourceFilter.allCases, id: \.self) { f in
              Button {
                sourceFilter = f
              } label: {
                if sourceFilter == f {
                  Label(f.title, image: .check)
                } else {
                  Text(verbatim: f.title)
                }
              }
            }
          } label: {
            filterPill(sourceFilter.title)
          }

          Menu {
            ForEach(ResultFilter.allCases, id: \.self) { f in
              Button {
                resultFilter = f
              } label: {
                if resultFilter == f {
                  Label(f.title, image: .check)
                } else {
                  Text(verbatim: f.title)
                }
              }
            }
          } label: {
            filterPill(resultFilter.title)
          }

          Spacer()
          Text("\(data.rows.count)")
            .font(Typography.facts)
            .foregroundStyle(Palette.ink3)
            .monospacedDigit()
        }
      }
      .listRowBackground(Color.clear)
      .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 4, trailing: 16))

      if data.rows.isEmpty {
        ContentUnavailableView("No matching records", image: .history)
          .listRowBackground(Color.clear)
      } else {
        ForEach(data.rows) { req in
          let badge = BotV2Labels.requestStatusLabel(req.status)
          let retries = data.earlier[req.id] ?? []
          Button {
            selectedRequest = req
          } label: {
            VStack(alignment: .leading, spacing: 4) {
              HStack(spacing: 6) {
                Text(verbatim: req.title.isEmpty ? req.projectName : req.title)
                  .font(Typography.scaled(15, .medium, relativeTo: .body))
                  .foregroundStyle(Palette.ink)
                  .lineLimit(1)
                if !retries.isEmpty {
                  BotMiniTag(verbatim: "\(retries.count + 1) tries")
                }
                Spacer(minLength: 4)
                Text(verbatim: badge.text)
                  .font(Typography.scaled(11, .semibold, relativeTo: .caption2))
                  .foregroundStyle(badge.ink)
                  .padding(.horizontal, 7)
                  .padding(.vertical, 2)
                  .background(badge.tint, in: Capsule())
              }
              HStack(spacing: 6) {
                BotSourceBadge(kind: req.source.kind, label: req.source.badgeLabel, compact: true)
                Text(verbatim: req.projectName.isEmpty ? host.displayName : req.projectName)
                  .lineLimit(1)
                Spacer()
                Text(verbatim: BotV2Labels.relativeTime(req.createdAt))
              }
              .font(Typography.scaled(12, relativeTo: .caption))
              .foregroundStyle(Palette.ink3)
            }
            .padding(.vertical, 2)
          }
          .buttonStyle(.plain)
        }
      }
    }
    .listStyle(.insetGrouped)
    .searchable(text: $query, prompt: Text("Search work record"))
    .navigationTitle("Work record")
    .navigationBarTitleDisplayMode(.inline)
    .navigationDestination(item: $selectedRequest) { req in
      BotTaskDetailView(host: host, bot: bot, requestId: req.id)
    }
  }

  private func filterPill(_ title: String) -> some View {
    HStack(spacing: 4) {
      Text(verbatim: title)
      Image(icon: .chevronDown).font(Typography.icon(10, .semibold))
    }
    .font(Typography.scaled(12.5, .medium, relativeTo: .caption))
    .foregroundStyle(Palette.ink)
    .padding(.horizontal, 10)
    .padding(.vertical, 6)
    .background(Palette.card, in: Capsule())
    .overlay { Capsule().strokeBorder(Palette.line, lineWidth: 0.5) }
  }
}
