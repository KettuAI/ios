import Foundation

/// How Discover matches what the search field holds, as the desktop's `matchesText` does: every
/// word of the query has to be somewhere in the item's texts, in any order.
public enum MarketTextMatch {
  public static func matches(_ parts: [String?], query: String) -> Bool {
    let words = query.lowercased().split(whereSeparator: \.isWhitespace)
    guard !words.isEmpty else { return true }
    let haystack = parts.compactMap(\.self).joined(separator: " ").lowercased()
    return words.allSatisfy { haystack.contains($0) }
  }
}

extension MarketLocales {
  /// The names and descriptions in every language it carries.
  var searchTexts: [String?] {
    guard case .texts(let map) = self else { return [] }
    return map.values.flatMap { [$0.name, $0.title, $0.description] }
  }
}

extension CommunityItem {
  /// The original text and every translation, so what a card shows in any language finds it.
  public var searchParts: [String?] {
    [name, slug, handle, description, category] + (tags ?? []) + (steps ?? []) + (locales?.searchTexts ?? [])
  }
}

extension CatalogServer {
  public var searchParts: [String?] {
    [title, publisher, description, id, category] + (tags ?? []) + (locales?.searchTexts ?? [])
  }
}

extension CatalogSkill {
  public var searchParts: [String?] {
    [name, publisher, description, category] + (tags ?? []) + (locales?.searchTexts ?? [])
  }
}
