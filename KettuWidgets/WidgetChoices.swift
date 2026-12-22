import AppIntents
import KettuKit
import SwiftUI
import UIKit
import WidgetKit

// What a widget's settings offer, read from what the app last wrote.

nonisolated enum Glance {
  static func sessions() -> SessionsSnapshot? {
    AppGroup.container.flatMap { AppGroupFile.sessions(in: $0).read() }
  }

  static func usage() -> UsageSnapshot? {
    AppGroup.container.flatMap { AppGroupFile.usage(in: $0).read() }
  }

  /// Whether the app has written its sessions: on a locked phone they are there but cannot be read.
  static var isLocked: Bool {
    AppGroup.container.map { FileManager.default.fileExists(atPath: AppGroupFile.sessions(in: $0).url.path) } ?? false
  }

  /// A Bot's face as a menu shows it.
  static func faceImage(_ key: String) -> DisplayRepresentation.Image? {
    guard let container = AppGroup.container, let face = AppGroupFile.faces(in: container).read()?.faces[key],
      let file = face.file(.idle, oneColor: false),
      let image = UIImage(contentsOfFile: BotFaces.folder(in: container).appending(path: file).path),
      let small = image.preparingThumbnail(of: CGSize(width: 90, height: 90))?.pngData()
    else { return nil }
    return DisplayRepresentation.Image(data: small)
  }
}

struct BotChoice: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Bot"
  static let defaultQuery = BotChoiceQuery()

  let id: String
  let name: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(name)", subtitle: nil, image: Glance.faceImage(id))
  }
}

struct BotChoiceQuery: EntityQuery {
  func entities(for identifiers: [BotChoice.ID]) async throws -> [BotChoice] {
    try await suggestedEntities().filter { identifiers.contains($0.id) }
  }

  func suggestedEntities() async throws -> [BotChoice] {
    (Glance.sessions()?.bots ?? []).map { BotChoice(id: $0.id, name: $0.name) }
  }
}

struct ProjectChoice: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Project"
  static let defaultQuery = ProjectChoiceQuery()

  let id: String
  let name: String
  let computer: String?

  var displayRepresentation: DisplayRepresentation {
    computer.map { DisplayRepresentation(title: "\(name)", subtitle: "\($0)") }
      ?? DisplayRepresentation(title: "\(name)")
  }
}

struct ProjectChoiceQuery: EntityQuery {
  func entities(for identifiers: [ProjectChoice.ID]) async throws -> [ProjectChoice] {
    try await suggestedEntities().filter { identifiers.contains($0.id) }
  }

  func suggestedEntities() async throws -> [ProjectChoice] {
    guard let snapshot = Glance.sessions() else { return [] }
    let several = (snapshot.hostNames?.count ?? 0) > 1
    return (snapshot.projects ?? []).map {
      ProjectChoice(id: $0.id, name: $0.name, computer: several ? $0.hostName : nil)
    }
  }
}

/// Where the Sessions and Overview widgets look: one computer, one Bot or one project; everything
/// when nothing is picked. A computer keeps its plain id, as widgets placed before the others were
/// offered saved it.
struct SessionHostFilter: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Source"
  static let defaultQuery = SessionHostQuery()

  private static let botPrefix = "bot|"
  private static let projectPrefix = "project|"

  let id: String
  let name: String
  var detail: String?

  var displayRepresentation: DisplayRepresentation {
    let image = id.hasPrefix(Self.botPrefix) ? Glance.faceImage(String(id.dropFirst(Self.botPrefix.count))) : nil
    if let detail { return DisplayRepresentation(title: "\(name)", subtitle: "\(detail)", image: image) }
    return DisplayRepresentation(title: "\(name)", subtitle: nil, image: image)
  }

  static func bot(_ bot: BotCard) -> SessionHostFilter {
    SessionHostFilter(id: botPrefix + bot.id, name: bot.name)
  }

  static func project(_ project: ProjectCard) -> SessionHostFilter {
    SessionHostFilter(id: projectPrefix + project.id, name: project.name, detail: project.hostName)
  }

  /// The computer picked, when it is one.
  var hostId: String? { id.hasPrefix(Self.botPrefix) || id.hasPrefix(Self.projectPrefix) ? nil : id }

  func narrow(_ snapshot: SessionsSnapshot) -> SessionsSnapshot {
    if id.hasPrefix(Self.botPrefix) { return snapshot.filtered(bot: String(id.dropFirst(Self.botPrefix.count))) }
    if id.hasPrefix(Self.projectPrefix) {
      return snapshot.filtered(project: String(id.dropFirst(Self.projectPrefix.count)))
    }
    return snapshot.filtered(hostId: id)
  }
}

struct SessionHostQuery: EntityQuery {
  func entities(for identifiers: [SessionHostFilter.ID]) async throws -> [SessionHostFilter] {
    all().filter { identifiers.contains($0.id) }
  }

  func suggestedEntities() async throws -> [SessionHostFilter] { all() }

  private func all() -> [SessionHostFilter] {
    guard let snapshot = Glance.sessions() else { return [] }
    return snapshot.availableHosts.map { SessionHostFilter(id: $0.id, name: $0.name) }
      + (snapshot.bots ?? []).map(SessionHostFilter.bot)
      + (snapshot.projects ?? []).map(SessionHostFilter.project)
  }
}

/// Whether a limit counts up to full or down to empty.
nonisolated enum LimitMetricMode: String, AppEnum, Sendable {
  case used
  case remaining

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Show"
  static let caseDisplayRepresentations: [LimitMetricMode: DisplayRepresentation] = [
    .used: "Used",
    .remaining: "Left",
  ]
}

/// One window, or one model pool's window, of an account.
struct LimitWindowChoice: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Window"
  static let defaultQuery = LimitWindowQuery()

  let id: String
  let name: String

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }

  init(_ selection: WidgetWindowSelection) {
    id = selection.id
    name = Self.displayName(for: selection)
  }

  static func displayName(for selection: WidgetWindowSelection) -> String {
    let window: String =
      switch selection.kind {
      case .dual: String(localized: "7 days and 5 hours")
      case .fiveHour: String(localized: "5 hours")
      case .weekly: String(localized: "7 days")
      case .other:
        switch selection.windowId {
        case "monthly": String(localized: "This month")
        case "annual": String(localized: "This year")
        default: selection.windowId ?? String(localized: "Plan limits")
        }
      }
    if let scope = selection.scope, !scope.isEmpty {
      return "\(WidgetWindowSelection.shortScope(scope)) · \(window)"
    }
    return window
  }
}

/// Rebuilds a saved window from its id.
struct LimitWindowQuery: EntityQuery {
  func entities(for identifiers: [LimitWindowChoice.ID]) async throws -> [LimitWindowChoice] {
    identifiers.compactMap { WidgetWindowSelection(id: $0).map(LimitWindowChoice.init) }
  }

  func suggestedEntities() async throws -> [LimitWindowChoice] {
    [WidgetWindowSelection.dual, .fiveHour, .weekly].map(LimitWindowChoice.init)
  }
}

/// The windows the picked account has.
struct LimitWindowOptionsProvider: DynamicOptionsProvider {
  @IntentParameterDependency<PlanLimitsIntent>(\.$account)
  var intent

  func results() async throws -> [LimitWindowChoice] {
    let now = Date.now.timeIntervalSince1970 * 1000
    return (Glance.usage() ?? UsageSnapshot()).widgetWindowOptions(accountKey: intent?.account.id, now: now)
      .map(LimitWindowChoice.init)
  }

  func defaultResult() async -> LimitWindowChoice? {
    let now = Date.now.timeIntervalSince1970 * 1000
    return LimitWindowChoice(
      (Glance.usage() ?? UsageSnapshot()).defaultWidgetWindow(accountKey: intent?.account.id, now: now))
  }
}

struct LimitAccount: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Account"
  static let defaultQuery = LimitAccountQuery()

  let id: String
  let name: String
  let detail: String?

  var displayRepresentation: DisplayRepresentation {
    detail.map { DisplayRepresentation(title: "\(name)", subtitle: "\($0)") } ?? DisplayRepresentation(title: "\(name)")
  }

  init(_ account: UsageSnapshot.Account) {
    id = account.key
    name = account.agentName
    detail = [account.tier, account.account].compactMap(\.self).filter { $0 != account.agentName }.first
  }
}

struct LimitAccountQuery: EntityQuery {
  func entities(for identifiers: [LimitAccount.ID]) async throws -> [LimitAccount] {
    try await suggestedEntities().filter { identifiers.contains($0.id) }
  }

  func suggestedEntities() async throws -> [LimitAccount] {
    (Glance.usage()?.accounts ?? []).map(LimitAccount.init)
  }
}
