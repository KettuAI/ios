import KettuKit
import SwiftUI

/// Public publisher page for both `@handle` cloud publishers (fetched via `market.community(publisher:)`)
/// and built-in catalog publishers such as GitHub, Anthropic or Linear.
struct MarketPublicPublisherPage: View {
  let model: MarketplaceModel
  /// Cloud publisher handle without `@`, or nil for a catalog-only publisher.
  let handle: String?
  let displayName: String
  var verified = false
  var since: String?

  @State private var pages = CommunityPages()
  /// Counts the reads of the first page, after each of which the next page is asked for anew.
  @State private var firstPages = 0
  @State private var filter: DiscoverFilter = .all
  @State private var open: MarketOpen?

  private var catalogEntries: [DiscoverEntry] {
    let needle = displayName.lowercased()
    var seen: Set<String> = []
    var list: [DiscoverEntry] = []

    for server in (model.catalog?.sections.flatMap(\.items) ?? [])
    where server.publisher.lowercased() == needle {
      let entry = DiscoverEntry.server(server)
      if seen.insert(entry.dedupeKey).inserted { list.append(entry) }
    }
    for skill in (model.skills?.catalog ?? []) where skill.publisher.lowercased() == needle {
      let entry = DiscoverEntry.skill(skill)
      if seen.insert(entry.dedupeKey).inserted { list.append(entry) }
    }
    return list
  }

  private var allEntries: [DiscoverEntry] {
    var seen: Set<String> = []
    var combined: [DiscoverEntry] = []
    for item in pages.items where item.kind != "plugin" {
      let entry = DiscoverEntry.community(item)
      if seen.insert(entry.dedupeKey).inserted { combined.append(entry) }
    }
    for entry in catalogEntries where seen.insert(entry.dedupeKey).inserted {
      combined.append(entry)
    }
    return combined
  }

  private var visibleEntries: [DiscoverEntry] {
    filter == .all ? allEntries : allEntries.filter { $0.filterKind == filter }
  }

  private var totalInstalls: Int {
    pages.items.reduce(0) { $0 + ($1.installs ?? 0) }
  }

  private var hasCloud: Bool { handle?.isEmpty == false }

  /// Whether what is listed is everything the publisher has.
  private var complete: Bool { !hasCloud || pages.isComplete }

  private func count(_ shown: Int) -> String {
    guard hasCloud else { return "\(shown)" }
    let listed = pages.items.count { $0.kind != "plugin" }
    return pages.countText(shown: shown, extra: max(allEntries.count - listed, 0))
  }

  var body: some View {
    Form {
      Section {
        headerView
      }

      if !allEntries.isEmpty {
        Section {
          filterBar
        }
      }

      if let error = pages.error, !pages.loading {
        Section {
          Text("Couldn't load listings: \(error)")
            .font(Typography.scaled(14, relativeTo: .subheadline))
            .foregroundStyle(Palette.ink2)
          Button("Try again") { Task { await loadCloudListings(refresh: true) } }
        }
      }

      if allEntries.isEmpty && hasCloud && (pages.loading || (!pages.read && pages.error == nil)) {
        Section {
          FormLoadingRow().padding(.vertical, 32).formBareRow()
        }
      } else if visibleEntries.isEmpty {
        if complete {
          Section {
            MarketNote(text: Text("Nothing public listed here yet."))
          }
        }
      } else {
        Section {
          ForEach(visibleEntries) { entry in
            DiscoverEntryLink(model: model, entry: entry, hideKind: filter != .all, open: $open)
          }
        } header: {
          // A filtered count is only known once every page is in.
          MarketGroupHeader(
            title: Text("Listings"), count: complete ? visibleEntries.count : nil
          ) { EmptyView() }
        }
      }

      moreSection
    }
    .deskForm()
    .contentMargins(.top, -10, for: .scrollContent)
    .kettuNavigationTitle(Text(verbatim: ""))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      if let shareURL = publicURL {
        ToolbarItem(placement: .topBarTrailing) {
          ShareLink(item: shareURL) { Image(icon: .share) }
            .accessibilityLabel(Text("Share publisher"))
        }
      }
    }
    .modifier(MarketSheetPresenter(open: $open))
    .marketToasts(quiet: open != nil)
    .task(id: handle ?? displayName) {
      await loadCloudListings()
    }
    .refreshable { await loadCloudListings(refresh: true) }
  }

  private var headerView: some View {
    VStack(spacing: 10) {
      if displayName == "Kettu" || handle == "kettu-labs" {
        MarketTile(art: .kettu, size: .hero)
      } else {
        AccountAvatar(name: displayName, size: 72)
      }

      VStack(spacing: 4) {
        HStack(spacing: 5) {
          Text(verbatim: displayName)
            .font(Typography.scaled(22, .bold, relativeTo: .title2))
            .foregroundStyle(Palette.ink)
          if verified || handle == "kettu-labs" {
            MarketVerified(size: 16)
          }
        }
        if let meta = subtitleLine {
          Text(verbatim: meta)
            .font(Typography.scaled(13.5, relativeTo: .footnote))
            .foregroundStyle(Palette.ink3)
        }
      }

      if !allEntries.isEmpty {
        HStack(spacing: 18) {
          statItem(value: count(allEntries.count), label: String(localized: "Listings"))
          if totalInstalls > 0 && complete {
            statItem(value: UsageFormat.count(totalInstalls), label: String(localized: "Installs"))
          }
        }
        .padding(.top, 4)
      }
    }
    .frame(maxWidth: .infinity)
    .padding(.vertical, 10)
    .padding(.horizontal, 16)
    .marketEdgeRow()
  }

  private func statItem(value: String, label: String) -> some View {
    HStack(spacing: 5) {
      Text(verbatim: value)
        .font(Typography.scaled(15, .semibold, relativeTo: .callout))
        .monospacedDigit()
        .foregroundStyle(Palette.ink)
      Text(verbatim: label)
        .font(Typography.scaled(13.5, relativeTo: .footnote))
        .foregroundStyle(Palette.ink3)
    }
  }

  private var subtitleLine: String? {
    var parts: [String] = []
    if let handle, !handle.isEmpty { parts.append("@\(handle)") }
    if let since, let date = MarketDates.parse(since) {
      let formatted = date.formatted(.dateTime.month(.abbreviated).year())
      parts.append(String(localized: "Since \(formatted)"))
    }
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
  }

  private var filterBar: some View {
    let available = DiscoverFilter.allCases.filter { kind in
      kind == .all || allEntries.contains(where: { $0.filterKind == kind })
    }
    return ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 8) {
        ForEach(available, id: \.self) { kind in
          let number =
            kind == .all ? count(allEntries.count) : "\(allEntries.count { $0.filterKind == kind })"
          FilterChip(
            title: Text(verbatim: complete || kind == .all ? "\(kind.name) \(number)" : kind.name), on: filter == kind
          ) {
            filter = kind
          }
        }
      }
      .padding(.horizontal, 16)
    }
    .marketEdgeRow()
    .sensoryFeedback(.selection, trigger: filter)
  }

  private var publicURL: URL? {
    guard let handle, !handle.isEmpty else { return nil }
    return URL(string: "https://kettu.sh/marketplace/@\(handle)")
  }

  /// The next page, read as the end of what was read comes into view.
  @ViewBuilder private var moreSection: some View {
    if let next = pages.next {
      Section {
        if let error = pages.moreError {
          Button {
            Task { await loadMore() }
          } label: {
            VStack(alignment: .leading, spacing: 2) {
              Text("Try again").foregroundStyle(Palette.primaryInk)
              Text("Couldn't read more: \(error)")
                .font(Typography.scaled(13.5, relativeTo: .footnote)).foregroundStyle(Palette.ink3)
            }
          }
        } else {
          FormLoadingRow().padding(.vertical, 16).formBareRow()
            .task(id: "\(next)#\(firstPages)") { await loadMore() }
        }
      }
    }
  }

  private func loadCloudListings(refresh: Bool = false) async {
    guard let handle, !handle.isEmpty, let token = pages.beginLoad(refresh: refresh) else { return }
    defer { if !pages.loading { firstPages += 1 } }
    do {
      let page = try await model.host.client.marketCommunity(publisher: handle, sort: .popular, refresh: refresh)
      pages.finishLoad(token: token, page: page)
    } catch {
      if error is CancellationError || Task.isCancelled {
        pages.cancelLoad(token: token)
      } else {
        pages.failLoad(token: token, error: error.localizedDescription)
      }
    }
  }

  private func loadMore() async {
    guard let handle, !handle.isEmpty, let (token, cursor) = pages.beginMore() else { return }
    do {
      let page = try await model.host.client.marketCommunity(publisher: handle, sort: .popular, cursor: cursor)
      pages.finishMore(token: token, page: page)
    } catch {
      if error is CancellationError || Task.isCancelled {
        pages.cancelMore(token: token)
      } else {
        pages.failMore(token: token, error: error.localizedDescription)
      }
    }
  }
}
