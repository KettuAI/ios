import Foundation

// Host theme catalog, installed theme wire models, and pure CSS color parser matching desktop
// `src/shared/themes.ts`.

public enum KettuThemeConstants {
  public static let builtinId = "kettu"
  public static let maxBytes = 256 * 1024

  /// Fallback token derivation order matching desktop `THEME_FALLBACKS`.
  public static let fallbacks: [(token: String, from: String)] = [
    ("primary-foreground", "bg-surface"),
    ("bg-raised", "bg-surface"),
    ("track", "border-default"),
    ("control-on", "attention"),
    ("switch-on", "control-on"),
    ("send", "control-on"),
    ("code-success", "success"),
    ("code-danger", "danger"),
    ("code-inline", "text-primary"),
  ]
}

public struct KettuThemeVariant: Codable, Hashable, Sendable {
  public var colors: [String: String]
  public var code: String?

  public init(colors: [String: String] = [:], code: String? = nil) {
    self.colors = colors
    self.code = code
  }

  private enum CodingKeys: String, CodingKey { case colors, code }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    colors = try c.decodeIfPresent([String: String].self, forKey: .colors) ?? [:]
    code = try c.decodeIfPresent(String.self, forKey: .code)
  }

  /// Resolves token color strings with desktop fallback inheritance applied.
  public func resolvedColors() -> [String: String] {
    var resolved = colors
    for (token, from) in KettuThemeConstants.fallbacks {
      if resolved[token] == nil, let inherited = resolved[from] {
        resolved[token] = inherited
      }
    }
    return resolved
  }
}

public struct KettuThemeFonts: Codable, Hashable, Sendable {
  public var ui: String?
  public var prose: String?
  public var code: String?

  public init(ui: String? = nil, prose: String? = nil, code: String? = nil) {
    self.ui = ui
    self.prose = prose
    self.code = code
  }
}

public struct KettuThemeDefinition: Codable, Hashable, Sendable {
  public var name: String
  public var author: String?
  public var version: String?
  public var fonts: KettuThemeFonts?
  public var light: KettuThemeVariant
  public var dark: KettuThemeVariant

  public init(
    name: String, author: String? = nil, version: String? = nil, fonts: KettuThemeFonts? = nil,
    light: KettuThemeVariant = KettuThemeVariant(), dark: KettuThemeVariant = KettuThemeVariant()
  ) {
    self.name = name
    self.author = author
    self.version = version
    self.fonts = fonts
    self.light = light
    self.dark = dark
  }
}

public struct InstalledThemePlugin: Codable, Hashable, Sendable {
  public var id: String
  public var title: String

  public init(id: String, title: String) {
    self.id = id
    self.title = title
  }
}

public struct InstalledTheme: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var theme: KettuThemeDefinition
  public var ignored: [String]
  public var catalog: String?
  public var plugin: InstalledThemePlugin?

  public init(
    id: String, theme: KettuThemeDefinition, ignored: [String] = [], catalog: String? = nil,
    plugin: InstalledThemePlugin? = nil
  ) {
    self.id = id
    self.theme = theme
    self.ignored = ignored
    self.catalog = catalog
    self.plugin = plugin
  }

  private enum CodingKeys: String, CodingKey { case id, theme, ignored, catalog, plugin }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    theme = try c.decode(KettuThemeDefinition.self, forKey: .theme)
    ignored = try c.decodeIfPresent([String].self, forKey: .ignored) ?? []
    catalog = try c.decodeIfPresent(String.self, forKey: .catalog)
    plugin = try c.decodeIfPresent(InstalledThemePlugin.self, forKey: .plugin)
  }
}

public struct ThemeFileError: Codable, Hashable, Sendable {
  public var code: String
  public var path: String?
  public var variant: String?

  public init(code: String, path: String? = nil, variant: String? = nil) {
    self.code = code
    self.path = path
    self.variant = variant
  }
}

public struct ThemeLoadFailure: Codable, Hashable, Sendable {
  public var code: String
  public var error: ThemeFileError?

  public init(code: String, error: ThemeFileError? = nil) {
    self.code = code
    self.error = error
  }
}

public struct FailedThemeEntry: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var failure: ThemeLoadFailure

  public init(id: String, failure: ThemeLoadFailure) {
    self.id = id
    self.failure = failure
  }
}

public struct HostThemes: Codable, Hashable, Sendable {
  public var installed: [InstalledTheme]
  public var failed: [FailedThemeEntry]

  public static let empty = HostThemes(installed: [], failed: [])

  public init(installed: [InstalledTheme] = [], failed: [FailedThemeEntry] = []) {
    self.installed = installed
    self.failed = failed
  }

  private enum CodingKeys: String, CodingKey { case installed, failed }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    installed = try c.decodeIfPresent([InstalledTheme].self, forKey: .installed) ?? []
    failed = try c.decodeIfPresent([FailedThemeEntry].self, forKey: .failed) ?? []
  }
}

public struct CatalogThemePreview: Codable, Hashable, Sendable {
  public var light: [String: String]
  public var dark: [String: String]

  public init(light: [String: String] = [:], dark: [String: String] = [:]) {
    self.light = light
    self.dark = dark
  }

  private enum CodingKeys: String, CodingKey { case light, dark }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    light = try c.decodeIfPresent([String: String].self, forKey: .light) ?? [:]
    dark = try c.decodeIfPresent([String: String].self, forKey: .dark) ?? [:]
  }
}

public struct CatalogTheme: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var name: String
  public var author: String
  public var version: String
  public var license: String
  public var preview: CatalogThemePreview
  /// `install`, `update`, or `installed`.
  public var action: String

  public init(
    id: String, name: String, author: String, version: String, license: String,
    preview: CatalogThemePreview = CatalogThemePreview(), action: String = "install"
  ) {
    self.id = id
    self.name = name
    self.author = author
    self.version = version
    self.license = license
    self.preview = preview
    self.action = action
  }
}

public struct ThemeCatalogState: Codable, Hashable, Sendable {
  /// `ok`, `unreachable`, `invalid`, or `newer-format`.
  public var status: String
  public var themes: [CatalogTheme]

  public var isOK: Bool { status == "ok" }

  public init(status: String, themes: [CatalogTheme] = []) {
    self.status = status
    self.themes = themes
  }

  private enum CodingKeys: String, CodingKey { case status, themes }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    status = try c.decode(String.self, forKey: .status)
    themes = try c.decodeIfPresent([CatalogTheme].self, forKey: .themes) ?? []
  }
}

public struct ThemeInstallResponse: Codable, Hashable, Sendable {
  /// `installed`, `conflict`, `failed`, or `cancelled`.
  public var status: String
  public var id: String?
  public var ignored: [String]
  public var show: Bool?
  public var token: String?
  public var name: String?
  public var installedName: String?
  public var file: String?
  public var error: ThemeFileError?

  public init(
    status: String, id: String? = nil, ignored: [String] = [], show: Bool? = nil,
    token: String? = nil, name: String? = nil, installedName: String? = nil,
    file: String? = nil, error: ThemeFileError? = nil
  ) {
    self.status = status
    self.id = id
    self.ignored = ignored
    self.show = show
    self.token = token
    self.name = name
    self.installedName = installedName
    self.file = file
    self.error = error
  }

  private enum CodingKeys: String, CodingKey {
    case status, id, ignored, show, token, name, installedName, file, error
  }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    status = try c.decode(String.self, forKey: .status)
    id = try c.decodeIfPresent(String.self, forKey: .id)
    ignored = try c.decodeIfPresent([String].self, forKey: .ignored) ?? []
    show = try c.decodeIfPresent(Bool.self, forKey: .show)
    token = try c.decodeIfPresent(String.self, forKey: .token)
    name = try c.decodeIfPresent(String.self, forKey: .name)
    installedName = try c.decodeIfPresent(String.self, forKey: .installedName)
    file = try c.decodeIfPresent(String.self, forKey: .file)
    error = try c.decodeIfPresent(ThemeFileError.self, forKey: .error)
  }
}

/// sRGB color channels in `0...1` parsed from theme CSS tokens (`#hex`, `rgb()`, `hsl()`,
/// `oklch()`, `oklab()`, `transparent`).
public struct ThemeColorRGBA: Hashable, Sendable {
  public var r: Double
  public var g: Double
  public var b: Double
  public var a: Double

  public init(r: Double, g: Double, b: Double, a: Double = 1) {
    self.r = min(1, max(0, r))
    self.g = min(1, max(0, g))
    self.b = min(1, max(0, b))
    self.a = min(1, max(0, a))
  }

  public static func parse(_ raw: String) -> ThemeColorRGBA? {
    let source = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    if source == "transparent" { return ThemeColorRGBA(r: 0, g: 0, b: 0, a: 0) }

    if source.hasPrefix("#") {
      let hex = String(source.dropFirst())
      guard [3, 4, 6, 8].contains(hex.count), hex.allSatisfy(\.isHexDigit) else { return nil }
      let full = hex.count <= 4 ? hex.flatMap { [$0, $0] }.map(String.init).joined() : hex
      func byte(_ offset: Int) -> Double {
        let start = full.index(full.startIndex, offsetBy: offset)
        let end = full.index(start, offsetBy: 2)
        return Double(Int(full[start..<end], radix: 16) ?? 0) / 255.0
      }
      return ThemeColorRGBA(r: byte(0), g: byte(2), b: byte(4), a: full.count == 8 ? byte(6) : 1)
    }

    guard let open = source.firstIndex(of: "("), source.hasSuffix(")") else { return nil }
    let name = String(source[..<open])
    guard ["rgb", "rgba", "hsl", "hsla", "oklch", "oklab"].contains(name) else { return nil }
    let args = String(source[source.index(after: open)..<source.index(before: source.endIndex)])

    var parts: [String]
    var alphaPart: String?
    if args.contains(",") {
      if args.contains("/") { return nil }
      parts = args.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
      if parts.count == 4 { alphaPart = parts.removeLast() }
    } else {
      let slashSplit = args.split(separator: "/", omittingEmptySubsequences: false)
      if slashSplit.count > 2 { return nil }
      parts = slashSplit[0].split(whereSeparator: \.isWhitespace).map(String.init)
      if slashSplit.count == 2 { alphaPart = slashSplit[1].trimmingCharacters(in: .whitespaces) }
    }
    guard parts.count == 3, parts.allSatisfy({ !$0.isEmpty }) else { return nil }
    guard let x = parseComponent(parts[0]), let y = parseComponent(parts[1]), let z = parseComponent(parts[2]) else {
      return nil
    }
    let alphaComp = alphaPart.map(parseComponent) ?? (0.0 + 1.0, "")
    guard let alphaComp, let alpha = amount(alphaComp, range: 1) else { return nil }

    switch name {
    case "rgb", "rgba":
      guard let r = amount(x, range: 255), let g = amount(y, range: 255), let b = amount(z, range: 255) else {
        return nil
      }
      return ThemeColorRGBA(r: r / 255.0, g: g / 255.0, b: b / 255.0, a: alpha)
    case "hsl", "hsla":
      guard let h = hue(x) else { return nil }
      let s = y.unit.isEmpty ? y.value / 100.0 : amount(y, range: 1)
      let l = z.unit.isEmpty ? z.value / 100.0 : amount(z, range: 1)
      guard let s, let l else { return nil }
      return fromHSL(h: h, s: min(1, max(0, s)), l: min(1, max(0, l)), alpha: alpha)
    case "oklch":
      guard let lightness = amount(x, range: 1), let chroma = amount(y, range: 0.4), let angle = hue(z) else {
        return nil
      }
      let rad = angle * .pi / 180.0
      return fromOklab(l: lightness, a: chroma * cos(rad), b: chroma * sin(rad), alpha: alpha)
    case "oklab":
      guard let lightness = amount(x, range: 1), let a = amount(y, range: 0.4), let b = amount(z, range: 0.4) else {
        return nil
      }
      return fromOklab(l: lightness, a: a, b: b, alpha: alpha)
    default:
      return nil
    }
  }

  private static func parseComponent(_ part: String) -> (value: Double, unit: String)? {
    if part == "none" { return (0, "") }
    let units = ["deg", "rad", "grad", "turn", "%"]
    for unit in units where part.hasSuffix(unit) {
      let numStr = String(part.dropLast(unit.count))
      if let value = Double(numStr), value.isFinite { return (value, unit) }
      return nil
    }
    guard let value = Double(part), value.isFinite else { return nil }
    return (value, "")
  }

  private static func amount(_ part: (value: Double, unit: String), range: Double) -> Double? {
    if part.unit == "%" { return (part.value / 100.0) * range }
    return part.unit.isEmpty ? part.value : nil
  }

  private static func hue(_ part: (value: Double, unit: String)) -> Double? {
    guard part.unit != "%" else { return nil }
    let factor: Double
    switch part.unit {
    case "", "deg": factor = 1
    case "rad": factor = 180.0 / .pi
    case "grad": factor = 0.9
    case "turn": factor = 360.0
    default: return nil
    }
    return ((part.value * factor).truncatingRemainder(dividingBy: 360.0) + 360.0).truncatingRemainder(dividingBy: 360.0)
  }

  private static func encodeSRGB(_ linear: Double) -> Double {
    let c = min(1, max(0, linear))
    return c <= 0.0031308 ? 12.92 * c : 1.055 * pow(c, 1.0 / 2.4) - 0.055
  }

  private static func fromOklab(l: Double, a: Double, b: Double, alpha: Double) -> ThemeColorRGBA {
    let l_ = pow(l + 0.3963377774 * a + 0.2158037573 * b, 3)
    let m_ = pow(l - 0.1055613458 * a - 0.0638541728 * b, 3)
    let s_ = pow(l - 0.0894841775 * a - 1.291485548 * b, 3)
    return ThemeColorRGBA(
      r: encodeSRGB(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
      g: encodeSRGB(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
      b: encodeSRGB(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
      a: alpha)
  }

  private static func fromHSL(h: Double, s: Double, l: Double, alpha: Double) -> ThemeColorRGBA {
    func channel(_ n: Double) -> Double {
      let k = (n + h / 30.0).truncatingRemainder(dividingBy: 12.0)
      return l - s * min(l, 1 - l) * max(-1, min(k - 3, 9 - k, 1))
    }
    return ThemeColorRGBA(r: channel(0), g: channel(8), b: channel(4), a: alpha)
  }
}
