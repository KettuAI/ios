import KettuKit
import SwiftUI
import UniformTypeIdentifiers

/// Appearance: color theme library synced from a computer, color mode as three small phones,
/// the text size Kettu follows with a sample reply in it, then motion, the app icon and the language.
struct AppearanceView: View {
  @Environment(AppModel.self) private var app
  @AppStorage(TextSizeChoice.key) private var textSize = TextSizeChoice.followsIOS
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @AppStorage("appearance") private var appearance = Appearance.system
  @State private var icon = AppIconChoice.current
  @State private var themes = ThemeStore.shared
  @State private var showLibrary = false
  @State private var removingTheme: InstalledTheme?
  @State private var toastText: String?
  @State private var actionError: String?

  private var targetHost: HostModel? { themes.targetHost(in: app) }
  private var activeLightColors: ThemePreviewColors {
    ThemePreviewColors.from(installed: themes.activeInstalledTheme, dark: false)
  }
  private var activeDarkColors: ThemePreviewColors {
    ThemePreviewColors.from(installed: themes.activeInstalledTheme, dark: true)
  }

  var body: some View {
    Form {
      themeSection
      colorModeSection
      textSizeSection
      otherSection
    }
    .formPage(Text("Appearance"))
    .overlay(alignment: .bottom) {
      if let toastText {
        ToastPill(text: Text(toastText))
          .padding(.bottom, 16)
          .transition(.move(edge: .bottom).combined(with: .opacity))
      }
    }
    .animation(.snappy(duration: 0.25), value: toastText)
    .onAppear { icon = AppIconChoice.current }
    .task(id: targetHost?.id) {
      await themes.refresh(from: targetHost)
    }
    .sheet(isPresented: $showLibrary) {
      ThemeLibrarySheet(
        themes: themes,
        host: targetHost,
        onInstalled: { name in
          showToast(String(localized: "Installed \"\(name)\" and switched to it."))
        })
    }
    .alert(
      removingTheme.map { String(localized: "Remove the theme \"\($0.theme.name)\"?") } ?? "",
      isPresented: Binding(get: { removingTheme != nil }, set: { if !$0 { removingTheme = nil } }),
      presenting: removingTheme
    ) { theme in
      Button("Cancel", role: .cancel) {}
      Button("Remove", role: .destructive) {
        Task { await confirmRemove(theme) }
      }
    } message: { theme in
      let hostLabel = targetHost?.displayName ?? themes.sourceHostName ?? String(localized: "your computer")
      if themes.selectedId == theme.id {
        Text(
          "This removes \"\(theme.theme.name)\" from \(hostLabel). This iPhone will switch back to Kettu.")
      } else {
        Text(
          "This removes \"\(theme.theme.name)\" from \(hostLabel). Any device using it switches back to Kettu.")
      }
    }
    .alert(
      String(localized: "Couldn't change theme"),
      isPresented: Binding(get: { actionError != nil }, set: { if !$0 { actionError = nil } })
    ) {
      Button("OK", role: .cancel) {}
    } message: {
      Text(actionError ?? "")
    }
  }

  // MARK: Sections

  private var themeSection: some View {
    let columns = Array(repeating: GridItem(.flexible(), spacing: 12), count: 3)
    return Section {
      LazyVGrid(columns: columns, spacing: 14) {
        themeTile(
          id: KettuThemeConstants.builtinId,
          name: "Kettu",
          light: .kettu(dark: false),
          dark: .kettu(dark: true),
          removable: nil)

        ForEach(themes.installed) { item in
          themeTile(
            id: item.id,
            name: item.theme.name,
            light: ThemePreviewColors.from(installed: item, dark: false),
            dark: ThemePreviewColors.from(installed: item, dark: true),
            removable: item)
        }

        moreThemesTile
      }
      .formRowInsets(EdgeInsets(top: 14, leading: 14, bottom: 12, trailing: 14))
    } header: {
      HStack {
        Text("Theme")
        if themes.loadingThemes {
          ProgressView().controlSize(.mini).padding(.leading, 4)
        }
        Spacer(minLength: 8)
        Text(themes.activeThemeName).fontWeight(.regular)
      }
    } footer: {
      FormFootnoteMark {
        if let hostName = targetHost?.displayName ?? themes.sourceHostName {
          if targetHost != nil {
            Text(
              "Themes are kept on \(hostName). The one you pick here changes only this iPhone. Hold an installed theme to remove it."
            )
          } else {
            Text(
              "Themes from \(hostName) are cached on this iPhone. Connect to browse or install more themes.")
          }
        } else {
          Text("Themes are kept on your computer. Connect to a computer to browse and install more themes.")
        }
      }
    }
  }

  private var colorModeSection: some View {
    Section {
      HStack(spacing: 12) {
        ForEach(Appearance.allCases) { mode($0) }
      }
      .formRowInsets(EdgeInsets(top: 14, leading: 14, bottom: 12, trailing: 14))
    } header: {
      Text("Color mode")
    }
  }

  private var textSizeSection: some View {
    Section {
      VStack(spacing: 12) {
        TextSizeSample()
        TextSizeSlider(textSize: $textSize)
      }
      .formRowInsets(EdgeInsets(top: 12, leading: 12, bottom: 12, trailing: 12))
    } header: {
      Text("Text size")
      Spacer(minLength: 8)
      if textSize == TextSizeChoice.followsIOS {
        Text("\(Text(TextSizeChoice.iosSize.name)), as in iOS").fontWeight(.regular)
      } else {
        Button("Use iOS size") { textSize = TextSizeChoice.followsIOS }
          .fontWeight(.regular)
          .foregroundStyle(Palette.control)
      }
    } footer: {
      FormFootnoteMark {
        Text("Follows the text size in iOS Settings until you move it. Replies, lists and menus scale together.")
      }
    }
  }

  private var otherSection: some View {
    Section {
      LabeledContent {
        Text(reduceMotion ? "On · follows iOS" : "Follows iOS")
      } label: {
        Label("Reduce motion", image: .activity)
      }
      NavigationLink(value: AppRoute.you(.appIcon)) {
        LabeledContent {
          AppIconValue(choice: icon)
        } label: {
          Label("App icon", image: .apps)
        }
      }
      NavigationLink(value: AppRoute.language) {
        LabeledContent {
          app.language.shownName
        } label: {
          Label("Language", image: .language)
        }
      }
    }
  }

  // MARK: Theme Tiles

  private func themeTile(
    id: String, name: String, light: ThemePreviewColors, dark: ThemePreviewColors, removable: InstalledTheme?
  ) -> some View {
    let chosen = themes.selectedId == id
    let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
    return Button {
      guard !chosen else { return }
      themes.select(id: id, crossFade: true)
    } label: {
      VStack(spacing: 8) {
        ZStack {
          PhonePreview(colors: light)
          PhonePreview(colors: dark).clipShape(LowerRightHalf())
        }
        .frame(height: 112)
        .clipShape(shape)
        .overlay(shape.strokeBorder(Palette.lineStrong, lineWidth: 0.5))
        .background {
          if chosen {
            shape.inset(by: -4).fill(Palette.controlTint)
            shape.inset(by: -1.5).fill(Palette.control)
          }
        }

        HStack(spacing: 4) {
          if chosen {
            Image(icon: .check).font(Typography.icon(14, .semibold)).foregroundStyle(Palette.control)
          }
          Text(name).lineLimit(1)
        }
        .font(Typography.scaled(13, .medium, relativeTo: .footnote))
        .foregroundStyle(chosen ? Palette.ink : Palette.ink2)
        .frame(height: 18)
      }
      .frame(maxWidth: .infinity)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .contextMenu {
      if let removable {
        if targetHost != nil {
          Button(role: .destructive) {
            removingTheme = removable
          } label: {
            Label("Remove theme", image: .trash)
          }
        } else {
          Text("Connect to your computer to remove themes")
        }
      }
    }
    .accessibilityLabel(name)
    .accessibilityAddTraits(chosen ? .isSelected : [])
  }

  private var moreThemesTile: some View {
    let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
    return Button {
      showLibrary = true
    } label: {
      VStack(spacing: 8) {
        ZStack {
          shape.fill(Palette.subtle)
          VStack(spacing: 6) {
            Image(icon: .plus)
              .font(Typography.icon(20, .medium))
              .foregroundStyle(Palette.control)
            Text("Library")
              .font(Typography.scaled(11, .medium, relativeTo: .caption2))
              .foregroundStyle(Palette.ink3)
          }
        }
        .frame(height: 112)
        .overlay(
          shape.strokeBorder(Palette.lineStrong, style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
        )

        Text("More themes")
          .lineLimit(1)
          .font(Typography.scaled(13, .medium, relativeTo: .footnote))
          .foregroundStyle(Palette.control)
          .frame(height: 18)
      }
      .frame(maxWidth: .infinity)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(Text("More themes"))
  }

  /// One color mode (`.mode`): a small phone in it, System half light and half dark, ringed when
  /// chosen, its name under it.
  private func mode(_ choice: Appearance) -> some View {
    let chosen = choice == appearance
    let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
    return Button {
      guard !chosen else { return }
      WindowCrossFade.run { appearance = choice }
    } label: {
      VStack(spacing: 9) {
        ZStack {
          switch choice {
          case .system:
            PhonePreview(colors: activeLightColors)
            PhonePreview(colors: activeDarkColors).clipShape(LowerRightHalf())
          case .light: PhonePreview(colors: activeLightColors)
          case .dark: PhonePreview(colors: activeDarkColors)
          }
        }
        .frame(height: 138)
        .clipShape(shape)
        .overlay(shape.strokeBorder(Palette.lineStrong, lineWidth: 0.5))
        .background {
          if chosen {
            shape.inset(by: -5).fill(Palette.controlTint)
            shape.inset(by: -1.5).fill(Palette.control)
          }
        }
        HStack(spacing: 4) {
          if chosen {
            Image(icon: .check).font(Typography.icon(15, .semibold)).foregroundStyle(Palette.control)
          }
          Text(choice.name)
        }
        .font(Typography.scaled(14, .medium, relativeTo: .subheadline))
        .foregroundStyle(chosen ? Palette.ink : Palette.ink2)
        .frame(height: 20)
      }
      .frame(maxWidth: .infinity)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel(choice.name)
    .accessibilityAddTraits(chosen ? .isSelected : [])
  }

  // MARK: Actions

  private func confirmRemove(_ theme: InstalledTheme) async {
    guard let host = targetHost else { return }
    do {
      try await themes.remove(theme: theme, on: host)
      showToast(String(localized: "Removed \"\(theme.theme.name)\"."))
    } catch {
      actionError = error.localizedDescription
    }
  }

  private func showToast(_ text: String) {
    toastText = text
    Task {
      try? await Task.sleep(for: .seconds(2.8))
      if toastText == text { toastText = nil }
    }
  }
}

// MARK: Theme Library Sheet

private struct ThemeLibrarySheet: View {
  let themes: ThemeStore
  let host: HostModel?
  let onInstalled: (String) -> Void

  @Environment(\.dismiss) private var dismiss
  @State private var query = ""
  @State private var previewing: CatalogTheme?
  @State private var showFileImporter = false
  @State private var conflictToken: String?
  @State private var conflictName: String?
  @State private var errorMessage: String?

  private var filteredThemes: [CatalogTheme] {
    let list = themes.catalog?.themes ?? []
    let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return list }
    return list.filter {
      $0.name.localizedCaseInsensitiveContains(trimmed) || $0.author.localizedCaseInsensitiveContains(trimmed)
    }
  }

  var body: some View {
    NavigationStack {
      Form {
        if host == nil {
          Section {
            Banner(tone: .neutral, icon: .computer) {
              VStack(alignment: .leading, spacing: 2) {
                Text("No computer online").fontWeight(.medium)
                Text("Connect to one of your computers to browse and install themes from the catalog.")
              }
            }
          }
        } else if let error = themes.catalogError, (themes.catalog?.themes.isEmpty ?? true) {
          Section {
            VStack(spacing: 12) {
              Image(icon: .alertCircle)
                .font(Typography.icon(28, .regular))
                .foregroundStyle(Palette.ink3)
              Text("Couldn't reach the theme catalog")
                .font(Typography.scaled(16, .semibold, relativeTo: .headline))
                .foregroundStyle(Palette.ink)
              Text(error)
                .font(Typography.scaled(14, relativeTo: .subheadline))
                .foregroundStyle(Palette.ink2)
                .multilineTextAlignment(.center)
              Button("Try again") {
                Task { await themes.loadCatalog(from: host, refresh: true) }
              }
              .buttonStyle(.primary())
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 18)
          }
        } else {
          Section {
            SearchField(prompt: Text("Search themes"), text: $query)
          }
          .listRowInsets(EdgeInsets(top: 6, leading: 12, bottom: 6, trailing: 12))

          if themes.loadingCatalog && filteredThemes.isEmpty {
            Section {
              HStack {
                Spacer()
                ProgressView()
                Spacer()
              }
              .padding(.vertical, 20)
            }
          } else {
            Section {
              ForEach(filteredThemes) { item in
                catalogRow(item)
              }
            } header: {
              HStack {
                Text("Catalog")
                Spacer()
                if let host {
                  Text("Installs on \(host.displayName)").fontWeight(.regular)
                }
              }
            }
          }

          Section {
            Button {
              showFileImporter = true
            } label: {
              Label("Install from a file…", image: .fileAdd)
                .foregroundStyle(Palette.ink)
            }
          } header: {
            Text("Custom theme")
          } footer: {
            FormFootnoteMark {
              Text(
                "Pick a Kettu theme .json file (up to 256 KB) to install on \(host?.displayName ?? String(localized: "your computer"))."
              )
            }
          }
        }
      }
      .formPage(Text("Themes"))
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Done") { dismiss() }
        }
        if host != nil {
          ToolbarItem(placement: .topBarTrailing) {
            Button {
              Task { await themes.loadCatalog(from: host, refresh: true) }
            } label: {
              Image(icon: .refresh)
            }
            .disabled(themes.loadingCatalog)
            .accessibilityLabel(Text("Refresh catalog"))
          }
        }
      }
      .task(id: host?.id) {
        if host != nil {
          await themes.loadCatalog(from: host, refresh: themes.catalog == nil)
        }
      }
      .sheet(item: $previewing) { item in
        ThemePreviewSheet(
          item: item,
          themes: themes,
          host: host,
          onDone: { installedName in
            previewing = nil
            dismiss()
            if let installedName { onInstalled(installedName) }
          })
      }
      .fileImporter(isPresented: $showFileImporter, allowedContentTypes: [.json]) { result in
        Task { await handleFileImport(result) }
      }
      .alert(
        String(localized: "Replace existing theme?"),
        isPresented: Binding(get: { conflictToken != nil }, set: { if !$0 { conflictToken = nil } })
      ) {
        Button("Cancel", role: .cancel) { conflictToken = nil }
        Button("Replace", role: .destructive) {
          if let token = conflictToken {
            Task { await confirmReplace(token: token) }
          }
        }
      } message: {
        Text("A theme named \"\(conflictName ?? "")\" is already installed. Replace it with this file?")
      }
      .alert(
        String(localized: "Couldn't install theme"),
        isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })
      ) {
        Button("OK", role: .cancel) {}
      } message: {
        Text(errorMessage ?? "")
      }
    }
  }

  private func catalogRow(_ item: CatalogTheme) -> some View {
    let installed = themes.installed.first(where: { $0.catalog == item.id || $0.id == item.id })
    let isBusy = themes.installingId == item.id
    return HStack(spacing: 12) {
      Button {
        previewing = item
      } label: {
        HStack(spacing: 12) {
          ThemeSwatch(
            light: ThemePreviewColors.from(colors: item.preview.light, dark: false),
            dark: ThemePreviewColors.from(colors: item.preview.dark, dark: true))
          VStack(alignment: .leading, spacing: 2) {
            Text(item.name)
              .font(Typography.scaled(16, .medium, relativeTo: .body))
              .foregroundStyle(Palette.ink)
            Text("\(item.author) · \(item.license)")
              .font(Typography.scaled(13, relativeTo: .footnote))
              .foregroundStyle(Palette.ink3)
              .lineLimit(1)
          }
          Spacer(minLength: 8)
        }
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)

      if isBusy {
        ProgressView().controlSize(.small)
      } else if item.action == "installed", let installed {
        if themes.selectedId == installed.id {
          Pill("Active", tone: .ok)
        } else {
          Button("Use") {
            themes.select(id: installed.id, crossFade: true)
            dismiss()
          }
          .buttonStyle(.secondary(.small))
        }
      } else if item.action == "update" {
        Button("Update") {
          Task { await install(item) }
        }
        .buttonStyle(.primary(.small))
      } else {
        Button("Install") {
          Task { await install(item) }
        }
        .buttonStyle(.primary(.small))
      }
    }
  }

  private func install(_ item: CatalogTheme) async {
    guard let host else { return }
    do {
      let response = try await themes.installCatalog(theme: item, on: host, activate: true)
      if response.status == "installed" {
        dismiss()
        onInstalled(item.name)
      } else if let err = response.error {
        errorMessage = err.code
      }
    } catch {
      errorMessage = error.localizedDescription
    }
  }

  private func handleFileImport(_ result: Result<URL, any Error>) async {
    guard let host else { return }
    do {
      let url = try result.get()
      let accessed = url.startAccessingSecurityScopedResource()
      defer { if accessed { url.stopAccessingSecurityScopedResource() } }
      let data = try Data(contentsOf: url)
      guard data.count <= KettuThemeConstants.maxBytes else {
        errorMessage = String(localized: "Theme files must be 256 KB or smaller.")
        return
      }
      guard let text = String(data: data, encoding: .utf8) else {
        errorMessage = String(localized: "This file isn't valid UTF-8 JSON.")
        return
      }
      let response = try await themes.installFile(fileName: url.lastPathComponent, text: text, on: host, activate: true)
      switch response.status {
      case "installed":
        dismiss()
        onInstalled(response.name ?? url.deletingPathExtension().lastPathComponent)
      case "conflict":
        conflictToken = response.token
        conflictName = response.installedName ?? response.name ?? url.deletingPathExtension().lastPathComponent
      default:
        errorMessage = response.error?.code ?? String(localized: "Couldn't read this theme file.")
      }
    } catch {
      errorMessage = error.localizedDescription
    }
  }

  private func confirmReplace(token: String) async {
    guard let host else { return }
    conflictToken = nil
    do {
      let response = try await themes.replaceConflict(token: token, on: host, activate: true)
      if response.status == "installed" {
        dismiss()
        onInstalled(response.name ?? conflictName ?? String(localized: "Theme"))
      } else {
        errorMessage = response.error?.code ?? String(localized: "Couldn't replace this theme.")
      }
    } catch {
      errorMessage = error.localizedDescription
    }
  }
}

// MARK: Theme Preview Sheet (Dual Light & Dark)

private struct ThemePreviewSheet: View {
  let item: CatalogTheme
  let themes: ThemeStore
  let host: HostModel?
  let onDone: (String?) -> Void

  @Environment(\.dismiss) private var dismiss
  @State private var busy = false
  @State private var errorMessage: String?

  private var installedEntry: InstalledTheme? {
    themes.installed.first(where: { $0.catalog == item.id || $0.id == item.id })
  }

  private var lightColors: ThemePreviewColors {
    if let installedEntry { return ThemePreviewColors.from(installed: installedEntry, dark: false) }
    return ThemePreviewColors.from(colors: item.preview.light, dark: false)
  }

  private var darkColors: ThemePreviewColors {
    if let installedEntry { return ThemePreviewColors.from(installed: installedEntry, dark: true) }
    return ThemePreviewColors.from(colors: item.preview.dark, dark: true)
  }

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(spacing: 20) {
          VStack(spacing: 4) {
            Text(item.name)
              .font(Typography.scaled(22, .semibold, relativeTo: .title2))
              .foregroundStyle(Palette.ink)
            Text("\(item.author) · v\(item.version) · \(item.license)")
              .font(Typography.scaled(14, relativeTo: .subheadline))
              .foregroundStyle(Palette.ink3)
          }
          .padding(.top, 8)

          HStack(spacing: 14) {
            previewPhone(title: String(localized: "Light"), colors: lightColors)
            previewPhone(title: String(localized: "Dark"), colors: darkColors)
          }
          .padding(.horizontal, 16)

          if let errorMessage {
            Banner(tone: .bad, icon: .alertCircle) {
              VStack(alignment: .leading, spacing: 2) {
                Text("Couldn't install").fontWeight(.medium)
                Text(errorMessage)
              }
            }
            .padding(.horizontal, 16)
          }

          VStack(spacing: 10) {
            actionButton
            if let host {
              Text("Installs on \(host.displayName) and applies to this iPhone.")
                .font(Typography.scaled(13, relativeTo: .footnote))
                .foregroundStyle(Palette.ink3)
                .multilineTextAlignment(.center)
            }
          }
          .padding(.horizontal, 16)
        }
        .padding(.bottom, 24)
      }
      .background(Palette.desk)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Close") { dismiss() }
        }
      }
    }
  }

  private func previewPhone(title: String, colors: ThemePreviewColors) -> some View {
    let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
    return VStack(spacing: 8) {
      PhonePreview(colors: colors)
        .frame(height: 220)
        .clipShape(shape)
        .overlay(shape.strokeBorder(Palette.lineStrong, lineWidth: 0.75))
      Text(title)
        .font(Typography.scaled(13, .medium, relativeTo: .footnote))
        .foregroundStyle(Palette.ink2)
    }
    .frame(maxWidth: .infinity)
  }

  @ViewBuilder
  private var actionButton: some View {
    if item.action == "installed", let installedEntry {
      if themes.selectedId == installedEntry.id {
        Button("Active on this iPhone") {}
          .buttonStyle(.secondary(fill: true))
          .disabled(true)
      } else {
        Button("Use this theme") {
          themes.select(id: installedEntry.id, crossFade: true)
          onDone(nil)
        }
        .buttonStyle(.primary(fill: true))
      }
    } else {
      Button {
        Task { await performInstall() }
      } label: {
        if busy {
          ProgressView().controlSize(.small)
        } else {
          Text(item.action == "update" ? "Update and use" : "Install and use")
        }
      }
      .buttonStyle(.primary(fill: true))
      .disabled(busy || host == nil)
    }
  }

  private func performInstall() async {
    guard let host else { return }
    busy = true
    errorMessage = nil
    defer { busy = false }
    do {
      let response = try await themes.installCatalog(theme: item, on: host, activate: true)
      if response.status == "installed" {
        onDone(item.name)
      } else {
        errorMessage = response.error?.code ?? String(localized: "Install failed.")
      }
    } catch {
      errorMessage = error.localizedDescription
    }
  }
}

private struct ThemeSwatch: View {
  let light: ThemePreviewColors
  let dark: ThemePreviewColors

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
    ZStack {
      ZStack(alignment: .topLeading) {
        light.bg
        Circle().fill(light.accent).frame(width: 9, height: 9).padding(6)
      }
      ZStack(alignment: .bottomTrailing) {
        dark.bg
        Circle().fill(dark.accent).frame(width: 9, height: 9).padding(6)
      }
      .clipShape(LowerRightHalf())
    }
    .frame(width: 40, height: 40)
    .clipShape(shape)
    .overlay(shape.strokeBorder(Palette.lineStrong, lineWidth: 0.5))
    .accessibilityHidden(true)
  }
}

/// The triangle under the diagonal from the top right to the bottom left, where System's phone is
/// dark.
nonisolated private struct LowerRightHalf: Shape {
  func path(in rect: CGRect) -> Path {
    Path { path in
      path.move(to: CGPoint(x: rect.maxX, y: rect.minY))
      path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
      path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
      path.closeSubpath()
    }
  }
}

/// A sketch of Home in one mode and theme palette: the top bar, the greeting, three rows, the tab
/// bar and the new session button.
private struct PhonePreview: View {
  let colors: ThemePreviewColors

  var body: some View {
    ZStack(alignment: .bottom) {
      colors.bg
      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 4) {
          Circle().fill(colors.ink.opacity(0.8)).frame(width: 11, height: 11)
          Capsule().fill(colors.subtle).frame(width: 34, height: 11)
        }
        GeometryReader { geo in
          RoundedRectangle(cornerRadius: 3).fill(colors.ink).frame(width: geo.size.width * 0.62, height: 6)
        }
        .frame(height: 6)
        .padding(.top, 10)
        .padding(.bottom, 1)
        ForEach(0..<3, id: \.self) { index in
          HStack(spacing: 5) {
            Circle().fill(index == 0 ? colors.accent : colors.subtle).frame(width: 10, height: 10)
            GeometryReader { geo in
              VStack(alignment: .leading, spacing: 4) {
                Capsule().fill(colors.line).frame(height: 4)
                Capsule().fill(colors.subtle).frame(height: 3)
              }
              .frame(width: index == 2 ? geo.size.width * 0.6 : geo.size.width, alignment: .leading)
            }
            .frame(height: 11)
          }
          .padding(.top, 8)
        }
        Spacer(minLength: 0)
      }
      .padding(.vertical, 11)
      .padding(.horizontal, 10)
      HStack(spacing: 9) {
        Capsule().fill(colors.bar).overlay(Capsule().strokeBorder(colors.edge, lineWidth: 0.5)).frame(height: 15)
        Circle().fill(colors.bar).overlay(Circle().strokeBorder(colors.edge, lineWidth: 0.5)).frame(
          width: 15, height: 15)
      }
      .shadow(color: .black.opacity(0.15), radius: 2, y: 1)
      .padding(.horizontal, 10)
      .padding(.bottom, 9)
    }
    .accessibilityHidden(true)
  }
}

/// The seven standard text sizes as steps between a small and a large A (`.slider`); the size is
/// applied when the thumb is let go, since every page is drawn again at it.
private struct TextSizeSlider: View {
  @Binding var textSize: Int
  @State private var dragged: Double?

  var body: some View {
    HStack(spacing: 12) {
      Text(verbatim: "A").font(.system(size: 13)).foregroundStyle(.secondary)
      Slider(
        value: Binding(
          get: { dragged ?? Double(TextSizeChoice.shownIndex(textSize)) },
          set: { dragged = $0 }),
        in: 0...Double(TextSizeChoice.sizes.count - 1), step: 1
      ) { editing in
        guard !editing, let dragged else { return }
        self.dragged = nil
        textSize = Int(dragged.rounded())
      }
      .accessibilityLabel(Text("Text size"))
      Text(verbatim: "A").font(.system(size: 20)).foregroundStyle(.secondary)
    }
    .padding(.horizontal, 4)
  }
}

/// The text size Kettu draws at: iOS's own until one of the seven standard sizes is picked on
/// Appearance, then that size on every window, set as a trait override so UIKit and SwiftUI type
/// both follow it.
@MainActor
enum TextSizeChoice {
  static let key = "textSize"
  /// Stored when no size is picked.
  static let followsIOS = -1
  static let sizes: [UIContentSizeCategory] = [
    .extraSmall, .small, .medium, .large, .extraLarge, .extraExtraLarge, .extraExtraExtraLarge,
  ]

  static func traits(_ stored: Int) -> UITraitCollection? {
    sizes.indices.contains(stored) ? UITraitCollection(preferredContentSizeCategory: sizes[stored]) : nil
  }

  /// iOS's own size for Kettu, Control Center's per-app size included; a window's override does not
  /// change it.
  static var iosSize: DynamicTypeSize {
    DynamicTypeSize(UIApplication.shared.preferredContentSizeCategory) ?? .large
  }

  /// The step the slider shows: the picked size, or iOS's own with accessibility sizes at the end.
  static func shownIndex(_ stored: Int) -> Int {
    if sizes.indices.contains(stored) { return stored }
    let ios = UIApplication.shared.preferredContentSizeCategory
    if ios.isAccessibilityCategory { return sizes.count - 1 }
    return sizes.firstIndex(of: ios) ?? 3
  }

  /// Sets the stored size on every window scene, or removes the override so iOS's size shows.
  static func apply(_ stored: Int) {
    Typography.sizeTraits = traits(stored)
    for scene in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }) {
      if sizes.indices.contains(stored) {
        scene.traitOverrides.preferredContentSizeCategory = sizes[stored]
      } else if scene.traitOverrides.contains(UITraitPreferredContentSizeCategory.self) {
        scene.traitOverrides.remove(UITraitPreferredContentSizeCategory.self)
      }
    }
  }
}

/// A sent message and a reply at the size Kettu shows them now (`.sample`).
private struct TextSizeSample: View {
  var body: some View {
    VStack(alignment: .leading, spacing: 9) {
      Text("Add a \(Text(verbatim: "--json").font(.system(.callout, design: .monospaced))) flag to the report.")
        .foregroundStyle(Palette.ink)
        .padding(.vertical, 7)
        .padding(.horizontal, 12)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Palette.line, lineWidth: 0.5))
        .frame(maxWidth: .infinity, alignment: .trailing)
      MarkdownText(
        markdown: String(localized: "The report command now takes `--json`. It prints the same rows the table shows."),
        selectsText: false)
    }
    .font(Typography.scaled(16, relativeTo: .callout))
    .padding(12)
    .background(Palette.subtle, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    .accessibilityElement(children: .combine)
  }
}

extension DynamicTypeSize {
  /// The size's name as iOS Settings says it.
  var name: LocalizedStringKey {
    switch self {
    case .xSmall: "Extra small"
    case .small: "Small"
    case .medium: "Medium"
    case .large: "Large"
    case .xLarge: "Extra large"
    case .xxLarge: "Extra extra large"
    case .xxxLarge: "Largest"
    default: "Accessibility size"
    }
  }
}

extension Appearance {
  var name: String {
    switch self {
    case .system: String(localized: "System")
    case .light: String(localized: "Light")
    case .dark: String(localized: "Dark")
    }
  }
}

/// Lays a picture of the window over it, makes the change, then fades the picture out, so a change
/// of the whole look cross-fades instead of jumping. A fade is no motion, so Reduce Motion keeps it.
@MainActor
enum WindowCrossFade {
  static func run(duration: TimeInterval = 0.3, _ change: () -> Void) {
    let window = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
      .first(where: \.isKeyWindow)
    guard let window, let picture = window.snapshotView(afterScreenUpdates: false) else {
      change()
      return
    }
    picture.isUserInteractionEnabled = false
    window.addSubview(picture)
    change()
    UIView.animate(withDuration: duration, delay: 0, options: [.curveEaseInOut, .allowUserInteraction]) {
      picture.alpha = 0
    } completion: { _ in
      picture.removeFromSuperview()
    }
  }
}
