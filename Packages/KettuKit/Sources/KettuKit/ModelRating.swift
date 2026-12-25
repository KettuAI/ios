import Foundation

/// Speed, quality and cost from 1 to 5, the desktop's table by model family: no agent reports
/// these, so a model of a family not listed shows no bars.
public struct ModelRating: Equatable, Sendable {
  public var speed: Int
  public var quality: Int
  public var cost: Int

  public init(speed: Int, quality: Int, cost: Int) {
    self.speed = speed
    self.quality = quality
    self.cost = cost
  }

  private nonisolated(unsafe) static let families: [(Regex<Substring>, ModelRating)] = [
    (/(?i)fable/, .init(speed: 1, quality: 5, cost: 5)),
    (/(?i)opus/, .init(speed: 2, quality: 5, cost: 4)),
    (/(?i)sonnet/, .init(speed: 4, quality: 4, cost: 3)),
    (/(?i)haiku/, .init(speed: 5, quality: 3, cost: 1)),
    (/(?i)\bsol\b|-sol\b/, .init(speed: 2, quality: 5, cost: 4)),
    (/(?i)astra/, .init(speed: 1, quality: 5, cost: 5)),
    (/(?i)terra/, .init(speed: 3, quality: 4, cost: 3)),
    (/(?i)luna/, .init(speed: 5, quality: 3, cost: 2)),
    // A vendor's fast tier, such as Gemini Flash, before the vendor's own row.
    (/(?i)flash|lite|turbo/, .init(speed: 5, quality: 3, cost: 1)),
    // Antigravity's Gemini 4 tiers, before the row for any Gemini.
    (/(?i)(?:^|[^a-z0-9])(?:carbon|argon)(?:$|[^a-z0-9])/, .init(speed: 2, quality: 5, cost: 4)),
    (/(?i)(?:^|[^a-z0-9])neon(?:$|[^a-z0-9])/, .init(speed: 3, quality: 4, cost: 3)),
    (/(?i)(?:^|[^a-z0-9])hydrogen(?:$|[^a-z0-9])/, .init(speed: 5, quality: 3, cost: 1)),
    // Before the mini row, which their names contain.
    (/(?i)gemini/, .init(speed: 3, quality: 5, cost: 3)),
    (/(?i)minimax/, .init(speed: 3, quality: 4, cost: 1)),
    (/(?i)nano/, .init(speed: 5, quality: 2, cost: 1)),
    (/(?i)mini/, .init(speed: 5, quality: 3, cost: 1)),
    (/(?i)deepseek/, .init(speed: 3, quality: 4, cost: 1)),
    (/(?i)kimi|\bk2\b/, .init(speed: 3, quality: 4, cost: 2)),
    (/(?i)qwen/, .init(speed: 3, quality: 4, cost: 2)),
    (/(?i)glm/, .init(speed: 3, quality: 4, cost: 2)),
    (/(?i)grok/, .init(speed: 3, quality: 4, cost: 3)),
    (/(?i)gpt-?oss/, .init(speed: 4, quality: 3, cost: 1)),
    (/(?i)codex/, .init(speed: 3, quality: 4, cost: 3)),
    (/(?i)gpt-?\d/, .init(speed: 3, quality: 4, cost: 3)),
    (/(?i)\bo[134]\b/, .init(speed: 2, quality: 5, cost: 4)),
  ]

  /// A row's rating: the agent's Default takes the bars of the model its description names.
  public static func of(row choice: ConfigOption.Choice) -> ModelRating? {
    let isDefault = choice.value.lowercased() == "default" || choice.name.lowercased().hasPrefix("default")
    guard isDefault else { return of(choice) }
    guard let description = choice.description else { return nil }
    return of(ConfigOption.Choice(value: description, name: description))
  }

  /// The family's rating; an older version rates a step lower, a long context costs a step more.
  public static func of(_ choice: ConfigOption.Choice) -> ModelRating? {
    let text = "\(choice.value) \(choice.name)"
    guard let found = families.first(where: { text.contains($0.0) })?.1 else { return nil }
    let older = choice.group?.localizedCaseInsensitiveContains("older") == true
    let long = text.contains(/(?i)\b1m\b|1m context|\[1m\]/)
    return ModelRating(
      speed: found.speed, quality: min(5, max(1, found.quality - (older ? 1 : 0))),
      cost: min(5, max(1, found.cost + (long ? 1 : 0))))
  }
}
