/// What the user changed in Edit project. It holds the changes, not a copy of the project, so a
/// field they left alone shows and keeps what the computer has now, and the folders and ignored
/// repositories they added or removed are added to or removed from the computer's lists as they are
/// at Save.
public struct ProjectEdit: Equatable, Sendable {
  /// A field the user changed, with what it was then: changing it back is no change.
  private struct Change<Value: Equatable & Sendable>: Equatable, Sendable {
    var from: Value
    var to: Value
  }

  private struct ListChange: Equatable, Sendable {
    private var added: [String] = []
    private var removed: [String] = []

    func applied(to list: [String], same: (String, String) -> Bool) -> [String] {
      var result = list.filter { item in !removed.contains { same($0, item) } }
      for item in added where !result.contains(where: { same($0, item) }) { result.append(item) }
      return result
    }

    mutating func add(_ item: String, to list: [String], same: (String, String) -> Bool) {
      forget(item, same: same)
      if !list.contains(where: { same($0, item) }) { added.append(item) }
    }

    mutating func remove(_ item: String, from list: [String], same: (String, String) -> Bool) {
      forget(item, same: same)
      if list.contains(where: { same($0, item) }) { removed.append(item) }
    }

    private mutating func forget(_ item: String, same: (String, String) -> Bool) {
      added.removeAll { same($0, item) }
      removed.removeAll { same($0, item) }
    }
  }

  private var name: Change<String>?
  private var icon: Change<ProjectIcon?>?
  private var folders = ListChange()
  private var ignored = ListChange()

  public init() {}

  // MARK: What the page shows

  /// Empty stands for the folder's name.
  public func name(of project: Project) -> String { keptName(on: project)?.to ?? Self.typedName(project) }

  public func icon(of project: Project) -> ProjectIcon? {
    if let icon { icon.to } else { project.icon }
  }

  /// The project's own folder first.
  public func folders(of project: Project) -> [String] {
    folders.applied(to: Self.liveFolders(project), same: Self.samePath)
  }

  public func ignored(of project: Project) -> [String] {
    ignored.applied(to: project.ignoreRepositories ?? [], same: Self.sameIgnore(project))
  }

  // MARK: What the user does

  public mutating func setName(_ text: String, on project: Project) {
    let from = keptName(on: project)?.from ?? Self.typedName(project)
    name = text == from ? nil : Change(from: from, to: text)
  }

  public mutating func setIcon(_ picked: ProjectIcon?, on project: Project) {
    let from = if let icon { icon.from } else { project.icon }
    icon = picked == from ? nil : Change(from: from, to: picked)
  }

  public mutating func addFolder(_ path: String, to project: Project) {
    folders.add(path, to: Self.liveFolders(project), same: Self.samePath)
  }

  /// The project's own folder stays.
  public mutating func removeFolder(_ path: String, from project: Project) {
    guard !Self.samePath(path, project.path) else { return }
    folders.remove(path, from: Self.liveFolders(project), same: Self.samePath)
  }

  public mutating func ignore(_ repository: String, in project: Project) {
    ignored.add(repository, to: project.ignoreRepositories ?? [], same: Self.sameIgnore(project))
  }

  public mutating func restore(_ repository: String, in project: Project) {
    ignored.remove(repository, from: project.ignoreRepositories ?? [], same: Self.sameIgnore(project))
  }

  // MARK: What Save sends

  /// Only the fields the user changed, and only where that differs from what the project has now.
  public func patch(for project: Project) -> ProjectPatch {
    var patch = ProjectPatch()
    if let name = keptName(on: project) {
      let to = name.to.trimmingCharacters(in: .whitespacesAndNewlines)
      if to != name.from.trimmingCharacters(in: .whitespacesAndNewlines), to != Self.typedName(project) {
        patch.name = .set(to.isEmpty ? nil : to)
      }
    }
    if let icon { patch.icon = ProjectIcon.iconPatch(initial: project.icon, draft: icon.to) }
    let nextFolders = folders(of: project)
    if nextFolders != Self.liveFolders(project) { patch.folders = .set(nextFolders) }
    let nextIgnored = ignored(of: project)
    if nextIgnored != project.ignoreRepositories ?? [] { patch.ignoreRepositories = .set(nextIgnored) }
    return patch
  }

  // MARK: Paths

  /// Whether two folder paths of a computer name the same folder.
  public static func samePath(_ a: String, _ b: String) -> Bool {
    let (a, b) = (SessionLocationInfo.normalizePath(a), SessionLocationInfo.normalizePath(b))
    guard a.contains("\\") || b.contains("\\") else { return a == b }
    return a.replacingOccurrences(of: "/", with: "\\").lowercased()
      == b.replacingOccurrences(of: "/", with: "\\").lowercased()
  }

  /// Ignored repositories are paths inside the project, matched by case except on Windows.
  private static func sameIgnore(_ project: Project) -> (String, String) -> Bool {
    let windows = project.path.contains("\\") || project.path.dropFirst().first == ":"
    return { windows ? $0.lowercased() == $1.lowercased() : $0 == $1 }
  }

  /// The name as typed, unless it only adds spaces and the computer has renamed the project since.
  private func keptName(on project: Project) -> Change<String>? {
    guard let name else { return nil }
    let same =
      name.to.trimmingCharacters(in: .whitespacesAndNewlines)
      == name.from.trimmingCharacters(in: .whitespacesAndNewlines)
    return same && name.from != Self.typedName(project) ? nil : name
  }

  private static func typedName(_ project: Project) -> String {
    project.customName == true ? project.name : ""
  }

  private static func liveFolders(_ project: Project) -> [String] {
    if let folders = project.folders, !folders.isEmpty { folders } else { [project.path] }
  }
}

/// The fields of `projects.update` to send.
public struct ProjectPatch: Equatable, Sendable {
  public var name: FieldPatch<String?> = .unchanged
  public var folders: FieldPatch<[String]> = .unchanged
  public var icon: FieldPatch<ProjectIcon?> = .unchanged
  public var ignoreRepositories: FieldPatch<[String]> = .unchanged

  public init() {}

  public var isEmpty: Bool { self == ProjectPatch() }
}
