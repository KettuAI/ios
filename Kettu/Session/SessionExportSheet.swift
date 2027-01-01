import KettuKit
import SwiftUI

/// The conversation as a Markdown file, to look over and share.
struct SessionExportSheet: View {
  let model: SessionModel

  private struct Document: Sendable {
    let filename: String
    let url: URL?
    let markdown: String
    let preview: String
    let count: Int
    let size: String
    let missing: String?
  }

  @State private var document: Document?
  /// The pages before the thread's own, read for the file alone.
  @State private var earlier = ThreadExport.Earlier(cursor: nil)
  /// The thread's first entry when those pages began to be read, which they go before.
  @State private var anchor: String?
  /// Where the first of them ended, to say how far the reading is.
  @State private var total = 0
  @State private var reading = true
  @State private var stopped = false
  @State private var attempt = 0

  private struct Read: Hashable {
    var attempt: Int
    var stopped: Bool
  }

  /// A thread read again from its computer may no longer hold where the earlier pages end.
  private var overtaken: Bool {
    anchor.map { anchor in !model.entries.contains { $0.id == anchor } } ?? false
  }

  /// What the file says it leaves out; nil when it holds the whole conversation.
  private var missing: String? {
    if earlier.cursor != nil || (stopped && anchor == nil && model.older != nil) {
      String(localized: "Earlier messages are not included.")
    } else if model.cachedAt != nil, anchor == nil {
      String(localized: "This is a saved copy; earlier messages may be missing.")
    } else {
      nil
    }
  }

  private var title: String {
    sessionTitle(summary: model.summary, session: model.session) ?? String(localized: "Conversation")
  }

  private var filename: String {
    let cleaned =
      title
      .replacingOccurrences(of: "/", with: "-")
      .replacingOccurrences(of: ":", with: "-")
      .trimmingCharacters(in: .whitespacesAndNewlines)
    let stem = cleaned.isEmpty ? "conversation" : String(cleaned.prefix(64))
    return "\(stem).md"
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      DrawerHead(title: Text("Export conversation"))

      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 11) {
          Image(icon: .doc)
            .font(Typography.icon(19))
            .foregroundStyle(Palette.ink2)
            .frame(width: 36, height: 36)
            .background(Palette.subtle, in: RoundedRectangle(cornerRadius: 10, style: .continuous))

          VStack(alignment: .leading, spacing: 1) {
            Text(verbatim: document?.filename ?? filename)
              .font(Typography.scaled(14.5, .semibold, relativeTo: .callout))
              .foregroundStyle(Palette.ink)
              .lineLimit(1)
              .truncationMode(.middle)
            Group {
              if let document {
                Text("\(document.count) messages · \(document.size)")
              } else {
                Text("Reading earlier messages…")
              }
            }
            .font(Typography.scaled(12.5, relativeTo: .caption))
            .foregroundStyle(Palette.ink3)
          }
          Spacer(minLength: 0)
        }
        .padding(12)

        Rectangle().fill(Palette.line).frame(height: 0.5)

        ScrollView {
          Text(verbatim: document?.preview ?? "")
            .font(Typography.mono(12, relativeTo: .caption))
            .foregroundStyle(Palette.ink2)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .textSelection(.enabled)
        }
        .frame(maxHeight: 280)
      }
      .hairlineCard()
      .padding(.horizontal, 16)

      if reading {
        HStack(spacing: 12) {
          ProgressView(value: total > 0 ? Double(total - (earlier.cursor ?? 0)) / Double(total) : 0)
          Button("Cancel") {
            stopped = true
          }
          .buttonStyle(.secondary(.small))
        }
        .padding(.horizontal, 20)
        .padding(.top, 12)
      } else if let missing = document?.missing {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
          Text(verbatim: missing)
            .font(Typography.scaled(13, relativeTo: .footnote))
            .foregroundStyle(Palette.danger)
            .fixedSize(horizontal: false, vertical: true)
          Spacer(minLength: 0)
          if model.cachedAt == nil, model.thread != nil {
            Button("Retry") {
              if overtaken { anchor = nil }
              document = nil
              stopped = false
              reading = true
              attempt += 1
            }
            .buttonStyle(.secondary(.small))
          }
        }
        .padding(.horizontal, 20)
        .padding(.top, 12)
      }

      Text("Tool output and thinking stay out.")
        .font(Typography.scaled(13, relativeTo: .footnote))
        .foregroundStyle(Palette.ink3)
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, 20)
        .padding(.top, 12)

      Group {
        if let exportURL = document?.url {
          ShareLink(item: exportURL) {
            Label {
              Text("Share…")
            } icon: {
              Image(icon: .share)
            }
            .frame(maxWidth: .infinity)
          }
          .buttonStyle(.primary(.large, fill: true))
        } else {
          ShareLink(item: document?.markdown ?? "") {
            Label {
              Text("Share…")
            } icon: {
              Image(icon: .share)
            }
            .frame(maxWidth: .infinity)
          }
          .buttonStyle(.primary(.large, fill: true))
          .disabled(document == nil)
        }
      }
      .padding(.horizontal, 16)
      .padding(.top, 16)
      .padding(.bottom, 12)
    }
    .drawerHeight(.fit)
    .task(id: Read(attempt: attempt, stopped: stopped)) {
      guard document == nil else { return }
      if !stopped, model.cachedAt == nil, model.thread != nil {
        await readEarlier()
        guard !Task.isCancelled, !stopped, !overtaken else { return }
      }
      reading = false
      await prepareDocument()
    }
    .onChange(of: reading && !stopped && overtaken) { _, overtaken in
      guard overtaken else { return }
      anchor = nil
      attempt += 1
    }
  }

  private func readEarlier() async {
    if anchor == nil {
      earlier = ThreadExport.Earlier(cursor: model.older)
      total = model.older ?? 0
      anchor = model.entries.first?.id
    }
    let client = model.host.client
    let id = model.id
    let read = await ThreadExport.read(earlier) { before in
      try await client.page(id, before: before)
    } reached: {
      earlier = $0
    }
    guard !Task.isCancelled else { return }
    earlier = read
  }

  nonisolated private static func writeTempMarkdownFile(_ markdown: String, filename: String) -> URL? {
    // A folder for each export: one still being written when its sheet closed can't replace a newer one.
    let dir = FileManager.default.temporaryDirectory
      .appendingPathComponent("kettu-export", isDirectory: true)
      .appendingPathComponent(UUID().uuidString, isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let fileURL = dir.appendingPathComponent(filename)
    do {
      try markdown.write(to: fileURL, atomically: true, encoding: .utf8)
      return fileURL
    } catch {
      return nil
    }
  }

  /// Freeze the thread and the notice together, including a partial read after Cancel.
  private func prepareDocument() async {
    let title = title
    let filename = filename
    let note = missing
    let previous = earlier.entries
    let current = model.entries
    let agentName = model.agentName
    var facts = ["Agent: \(agentName)"]
    if let session = model.session,
      let title = model.host.modelTitle(model.config, provider: model.effectiveProvider, agentId: session.agentId)
    {
      facts.append("Model: \(title.words)")
    }
    if let projectPath = model.projectPath, model.summary?.scratch != true {
      facts.append("Project: \(model.host.projectName(projectPath))")
    }
    if let createdAt = model.session?.createdAt ?? model.summary?.createdAt {
      let started = Date(timeIntervalSince1970: createdAt / 1000).formatted(date: .abbreviated, time: .shortened)
      facts.append("Started: \(started)")
    }
    facts.append("Exported: \(Date.now.formatted(date: .abbreviated, time: .shortened))")
    let result = await Task.detached(priority: .userInitiated) { [facts] in
      let entries = ThreadExport.joined(previous, current)
      let markdown = ThreadExport.markdown(title: title, facts: facts, agent: agentName, entries: entries, note: note)
      let url = Self.writeTempMarkdownFile(markdown, filename: filename)
      let prefix = markdown.prefix(6000)
      return Document(
        filename: filename, url: url, markdown: url == nil ? markdown : "",
        preview: String(prefix) + (prefix.endIndex == markdown.endIndex ? "" : "…"),
        count: ThreadExport.messageCount(entries),
        size: ByteCountFormatter.string(fromByteCount: Int64(markdown.utf8.count), countStyle: .file),
        missing: note)
    }.value
    if !Task.isCancelled { document = result }
  }
}
