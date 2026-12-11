import Foundation

extension HostClient {
  // MARK: Themes (`themes.*`)

  public func hostThemes() async throws -> HostThemes {
    try await call("themes.get")
  }

  public func themeCatalog(refresh: Bool = false) async throws -> ThemeCatalogState {
    try await call("themes.catalog", ["refresh": .bool(refresh)])
  }

  public func installCatalogTheme(id: String) async throws -> ThemeInstallResponse {
    try await call("themes.installCatalog", ["id": .string(id)])
  }

  public func addTheme(file: String, text: String) async throws -> ThemeInstallResponse {
    try await call("themes.add", ["file": .string(file), "text": .string(text)])
  }

  public func replaceTheme(token: String) async throws -> ThemeInstallResponse {
    try await call("themes.replace", ["token": .string(token)])
  }

  public func removeTheme(id: String) async throws {
    try await send("themes.remove", ["id": .string(id)])
  }
}
