import Foundation
import KettuKit
import SwiftUI
import UIKit

/// Manages color themes on this iPhone: tracks the chosen theme (`kettu` or an installed theme),
/// caches installed themes from the active computer, applies CSS token overrides to `Palette`,
/// and bumps `KettuThemeGenerationTrait` across all window scenes so every screen updates live.
@Observable
@MainActor
final class ThemeStore {
  static let shared = ThemeStore()

  private static let selectedIdKey = "kettu.theme.selectedId.v1"
  private static let installedCacheKey = "kettu.theme.installedCache.v1"
  private static let sourceHostNameKey = "kettu.theme.sourceHostName.v1"

  private(set) var selectedId: String
  private(set) var installed: [InstalledTheme] = []
  private(set) var catalog: ThemeCatalogState?
  private(set) var loadingThemes = false
  private(set) var loadingCatalog = false
  private(set) var catalogError: String?
  private(set) var installingId: String?
  private(set) var sourceHostId: String?
  private(set) var sourceHostName: String?
  private(set) var generation = 0

  private init() {
    selectedId = UserDefaults.standard.string(forKey: Self.selectedIdKey) ?? KettuThemeConstants.builtinId
    sourceHostName = UserDefaults.standard.string(forKey: Self.sourceHostNameKey)
    if let data = UserDefaults.standard.data(forKey: Self.installedCacheKey),
      let cached = try? JSONDecoder().decode([InstalledTheme].self, from: data)
    {
      installed = cached
    }
    applyCurrentSelection(crossFade: false)
  }

  /// Display name of the currently active theme (e.g. `"Kettu"`, `"Nord"`, `"Catppuccin"`).
  var activeThemeName: String {
    guard selectedId != KettuThemeConstants.builtinId else { return "Kettu" }
    return installed.first(where: { $0.id == selectedId })?.theme.name ?? "Kettu"
  }

  /// The currently active installed theme definition, or `nil` when built-in Kettu is selected.
  var activeInstalledTheme: InstalledTheme? {
    guard selectedId != KettuThemeConstants.builtinId else { return nil }
    return installed.first(where: { $0.id == selectedId })
  }

  /// Resolves which computer stores and fetches themes: the selected computer on Home if online,
  /// otherwise the first online computer owned by this user, otherwise any online computer.
  func targetHost(in app: AppModel) -> HostModel? {
    if let filterId = app.hostFilter,
      let preferred = app.hosts.first(where: { $0.id == filterId && $0.state.isConnected })
    {
      return preferred
    }
    if let ownedOnline = app.hosts.first(where: { $0.info.sharedBy == nil && $0.state.isConnected }) {
      return ownedOnline
    }
    return app.hosts.first(where: { $0.state.isConnected })
  }

  /// Fetches installed themes from the target computer and caches them locally on this iPhone.
  func refresh(from host: HostModel?) async {
    guard let host, host.state.isConnected else { return }
    loadingThemes = true
    defer { loadingThemes = false }
    do {
      let result = try await host.client.hostThemes()
      installed = result.installed
      sourceHostId = host.id
      sourceHostName = host.displayName
      persistInstalled()
      UserDefaults.standard.set(host.displayName, forKey: Self.sourceHostNameKey)
      if selectedId != KettuThemeConstants.builtinId, !installed.contains(where: { $0.id == selectedId }) {
        select(id: KettuThemeConstants.builtinId, crossFade: true)
      } else {
        applyCurrentSelection(crossFade: false)
      }
    } catch {
      // Older hosts without `themes.get` keep the local cache intact.
    }
  }

  /// Loads the remote theme catalog via the computer (`themes.catalog`).
  func loadCatalog(from host: HostModel?, refresh: Bool = false) async {
    guard let host, host.state.isConnected else {
      catalogError = String(localized: "No computer is online right now.")
      return
    }
    loadingCatalog = true
    catalogError = nil
    defer { loadingCatalog = false }
    do {
      let result = try await host.client.themeCatalog(refresh: refresh)
      catalog = result
      sourceHostId = host.id
      sourceHostName = host.displayName
      UserDefaults.standard.set(host.displayName, forKey: Self.sourceHostNameKey)
      if !result.isOK {
        catalogError = Self.catalogProblemText(result.status, hostName: host.displayName)
      }
    } catch {
      catalogError = error.localizedDescription
    }
  }

  /// Selects a theme on this iPhone (`kettu` or an installed theme id) and live-updates the UI.
  func select(id: String, crossFade: Bool = true) {
    let valid = id == KettuThemeConstants.builtinId || installed.contains(where: { $0.id == id })
    let next = valid ? id : KettuThemeConstants.builtinId
    selectedId = next
    UserDefaults.standard.set(next, forKey: Self.selectedIdKey)
    applyCurrentSelection(crossFade: crossFade)
  }

  /// Installs a catalog theme onto the computer, refreshes installed themes, and optionally activates it.
  @discardableResult
  func installCatalog(theme: CatalogTheme, on host: HostModel, activate: Bool = true) async throws
    -> ThemeInstallResponse
  {
    installingId = theme.id
    defer { installingId = nil }
    let response = try await host.client.installCatalogTheme(id: theme.id)
    if response.status == "installed", let installedId = response.id {
      await refresh(from: host)
      await loadCatalog(from: host, refresh: false)
      if activate {
        select(id: installedId, crossFade: true)
      }
    }
    return response
  }

  /// Installs a theme from a `.json` file onto the computer (`themes.add`).
  func installFile(fileName: String, text: String, on host: HostModel, activate: Bool = true) async throws
    -> ThemeInstallResponse
  {
    let response = try await host.client.addTheme(file: fileName, text: text)
    if response.status == "installed", let installedId = response.id {
      await refresh(from: host)
      if activate {
        select(id: installedId, crossFade: true)
      }
    }
    return response
  }

  /// Confirms replacing an existing theme after `themes.add` returned `.conflict` (`themes.replace`).
  func replaceConflict(token: String, on host: HostModel, activate: Bool = true) async throws -> ThemeInstallResponse {
    let response = try await host.client.replaceTheme(token: token)
    if response.status == "installed", let installedId = response.id {
      await refresh(from: host)
      if activate {
        select(id: installedId, crossFade: true)
      }
    }
    return response
  }

  /// Removes an installed theme from the computer (`themes.remove`).
  func remove(theme: InstalledTheme, on host: HostModel) async throws {
    try await host.client.removeTheme(id: theme.id)
    installed.removeAll { $0.id == theme.id }
    persistInstalled()
    if selectedId == theme.id {
      select(id: KettuThemeConstants.builtinId, crossFade: true)
    }
    await loadCatalog(from: host, refresh: false)
  }

  // MARK: Private

  private func persistInstalled() {
    if let data = try? JSONEncoder().encode(installed) {
      UserDefaults.standard.set(data, forKey: Self.installedCacheKey)
    }
  }

  /// Applies the current theme generation trait to all connected window scenes (needed on cold start
  /// once the first `UIWindowScene` finishes connecting, as well as after live theme switches).
  func syncWindowScenes() {
    for scene in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }) {
      scene.traitOverrides[KettuThemeGenerationTrait.self] = generation
    }
  }

  private func applyCurrentSelection(crossFade: Bool) {
    let apply = {
      if let active = self.activeInstalledTheme {
        let lightMap = Self.parsedOverrides(from: active.theme.light.resolvedColors())
        let darkMap = Self.parsedOverrides(from: active.theme.dark.resolvedColors())
        Palette.applyThemeOverrides(light: lightMap, dark: darkMap)
      } else {
        Palette.clearThemeOverrides()
      }
      self.generation &+= 1
      self.syncWindowScenes()
    }
    if crossFade {
      WindowCrossFade.run(apply)
    } else {
      apply()
    }
  }

  private static func parsedOverrides(from raw: [String: String]) -> [String: PaletteThemeOverrides.RGBA] {
    var result: [String: PaletteThemeOverrides.RGBA] = [:]
    result.reserveCapacity(raw.count)
    for (token, css) in raw {
      if let rgba = ThemeColorRGBA.parse(css) {
        result[token] = PaletteThemeOverrides.RGBA(r: rgba.r, g: rgba.g, b: rgba.b, a: rgba.a)
      }
    }
    return result
  }

  private static func catalogProblemText(_ status: String, hostName: String) -> String {
    switch status {
    case "unreachable":
      String(localized: "\(hostName) couldn't reach the theme catalog. Check its connection and try again.")
    case "newer-format":
      String(localized: "Update Kettu on \(hostName) to browse newer themes from the catalog.")
    default:
      String(localized: "The theme catalog returned an unreadable response.")
    }
  }
}

/// Preview colors extracted for a built-in, installed, or catalog theme in one color mode.
struct ThemePreviewColors: Hashable, Sendable {
  var bg: Color
  var card: Color
  var subtle: Color
  var ink: Color
  var line: Color
  var accent: Color
  var bar: Color
  var edge: Color

  static func kettu(dark: Bool) -> ThemePreviewColors {
    ThemePreviewColors(
      bg: dark ? Color(hex: 0x141416) : .white,
      card: dark ? Color(hex: 0x212124) : .white,
      subtle: dark ? Color(hex: 0x2A2A2D) : Color(hex: 0xEEEEF0),
      ink: dark ? Color.white.opacity(0.86) : Color.black.opacity(0.78),
      line: dark ? Color.white.opacity(0.17) : Color.black.opacity(0.13),
      accent: Color(hex: 0xF2581B),
      bar: dark ? Color(red: 52 / 255, green: 52 / 255, blue: 56 / 255).opacity(0.9) : Color.white.opacity(0.85),
      edge: dark ? Color.white.opacity(0.14) : Color.black.opacity(0.10))
  }

  static func from(colors raw: [String: String], dark: Bool) -> ThemePreviewColors {
    let base = kettu(dark: dark)
    func pick(_ keys: String...) -> Color? {
      for key in keys {
        if let css = raw[key], let rgba = ThemeColorRGBA.parse(css) {
          return Color(red: rgba.r, green: rgba.g, blue: rgba.b, opacity: rgba.a)
        }
      }
      return nil
    }
    let bg = pick("bg-app") ?? base.bg
    let card = pick("bg-surface") ?? bg
    let subtle = pick("bg-subtle", "bg-sidebar") ?? base.subtle
    let ink = pick("text-primary") ?? base.ink
    let line = pick("border-default") ?? base.line
    let accent = pick("attention-dot", "attention", "control-on") ?? base.accent
    let bar = pick("bg-raised", "bg-surface") ?? base.bar
    let edge = pick("border-strong", "border-default") ?? base.edge
    return ThemePreviewColors(
      bg: bg, card: card, subtle: subtle, ink: ink, line: line, accent: accent, bar: bar, edge: edge)
  }

  static func from(installed: InstalledTheme?, dark: Bool) -> ThemePreviewColors {
    guard let installed else { return kettu(dark: dark) }
    let resolved = (dark ? installed.theme.dark : installed.theme.light).resolvedColors()
    return from(colors: resolved, dark: dark)
  }
}
