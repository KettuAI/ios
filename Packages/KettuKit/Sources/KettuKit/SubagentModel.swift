import Foundation

/// What a sub-agent runs on: its model and how hard that thinks, as the host tells them of it.
public struct SubagentModel: Hashable, Sendable {
  public var model: String?
  public var effort: String?

  /// The efforts an agent puts in parentheses behind the model, as Pi does.
  private static let efforts: Set<String> = ["off", "minimal", "low", "medium", "high", "xhigh", "max"]

  /// Takes only what the host says; the model and effort of the session that started it are its own.
  public init(_ info: SubagentInfo?) {
    model = Self.told(info?.model)
    effort = Self.told(info?.effort)
    guard effort == nil, let model, model.hasSuffix(")"), let open = model.range(of: " (") else { return }
    let name = model[..<open.lowerBound]
    let level = String(model[open.upperBound...].dropLast())
    guard !name.isEmpty, !name.contains(where: \.isWhitespace), Self.efforts.contains(level) else { return }
    self.model = String(name)
    effort = level
  }

  /// The model in the model menu of the session that started it, nil when it lists none such.
  public func choice(in config: [ConfigOption]) -> ConfigOption.Choice? {
    guard let model else { return nil }
    let choices = config.first { $0.category == .model }?.choices ?? []
    let key = Self.canonical(model)
    guard
      let choice = choices.first(where: { $0.modelId.map(Self.canonical) == key })
        ?? choices.first(where: { Self.canonical($0.value) == key })
    else { return nil }
    return choice.shownAs.flatMap { value in choices.first { $0.value == value && !$0.name.isEmpty } } ?? choice
  }

  /// The effort's name in the effort menu of the session that started it, else the level's own; nil
  /// while the model is not known.
  public func effortName(in config: [ConfigOption]) -> String? {
    guard model != nil, let effort else { return nil }
    let option = config.first { $0.category == .thoughtLevel }
    if let name = option?.effortDisplayName(for: effort), name != effort { return name }
    return effort.prefix(1).uppercased() + effort.dropFirst()
  }

  private static func told(_ text: String?) -> String? {
    let text = text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    return text.isEmpty ? nil : text
  }

  /// One model under the ids it goes by: without a window in brackets or a release date.
  private static func canonical(_ id: String) -> String {
    id.replacing(/\[[^\]]*\]$/, with: "").replacing(/-\d{8}$/, with: "").lowercased()
  }
}
