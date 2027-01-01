import Foundation

/// Locale-aware parsing and sign handling for GenUI `number_input` fields.
public enum GenUiNumberInput {
  /// Whether a field with optional `min` bound allows negative values.
  public static func allowsNegative(min: Double?) -> Bool {
    min.map { $0 < 0 } ?? true
  }

  /// Clamps a finite numeric value to optional inclusive `min` / `max` bounds.
  public static func clamp(_ value: Double, min lo: Double? = nil, max hi: Double? = nil) -> Double {
    var out = value
    if let lo { out = Swift.max(lo, out) }
    if let hi { out = Swift.min(hi, out) }
    return out == 0 ? 0 : out
  }

  /// Parses user-typed numeric text using the locale's decimal/grouping separators (and always
  /// accepting ASCII `.` and Unicode minus `−`), returning `nil` for empty or incomplete text.
  public static func parse(
    _ raw: String,
    locale: Locale = .current,
    min: Double? = nil,
    max: Double? = nil
  ) -> Double? {
    let trimmed =
      raw
      .trimmingCharacters(in: .whitespacesAndNewlines)
      .replacingOccurrences(of: "\u{2212}", with: "-")
      .replacingOccurrences(of: "\u{00A0}", with: "")
      .replacingOccurrences(of: "\u{202F}", with: "")
      .replacingOccurrences(of: " ", with: "")
    guard !trimmed.isEmpty, trimmed != "-", trimmed != ".", trimmed != ",", trimmed != "-.", trimmed != "-,"
    else {
      return nil
    }

    let decimalSep = locale.decimalSeparator ?? "."
    let groupingSep = locale.groupingSeparator ?? ""

    // Separators in the wrong places are a slip, not another number.
    if !groupingSep.isEmpty, groupingSep != decimalSep, trimmed.contains(groupingSep),
      decimalSep == "." || trimmed.contains(decimalSep)
    {
      let parts = trimmed.components(separatedBy: decimalSep)
      let groups = parts[0].drop { $0 == "-" }.components(separatedBy: groupingSep)
      guard parts.count <= 2, parts.count == 1 || !parts[1].contains(groupingSep),
        (1...3).contains(groups[0].count), groups.last?.count == 3,
        groups.dropFirst().allSatisfy({ (2...3).contains($0.count) })
      else { return nil }
    }

    let parsed: Double?
    if decimalSep != "." {
      if trimmed.contains(decimalSep) {
        var normalized = trimmed
        if !groupingSep.isEmpty && groupingSep != decimalSep {
          normalized = normalized.replacingOccurrences(of: groupingSep, with: "")
        }
        normalized = normalized.replacingOccurrences(of: decimalSep, with: ".")
        parsed = parseStrictDouble(normalized)
      } else {
        parsed = parseStrictDouble(trimmed)
      }
    } else {
      let normalized =
        (!groupingSep.isEmpty && groupingSep != ".")
        ? trimmed.replacingOccurrences(of: groupingSep, with: "")
        : trimmed
      parsed = parseStrictDouble(normalized)
    }

    guard let value = parsed, value.isFinite else { return nil }
    return clamp(value, min: min, max: max)
  }

  private static func parseStrictDouble(_ text: String) -> Double? {
    // A very large or small value is shown with an exponent, and can be left as it is shown.
    if let value = Double(text), text.contains("e"), GenUiValue.formatNumber(value) == text { return value }
    // Reject trailing/leading weirdness like "1e" or "NaN"/"inf".
    guard text.range(of: #"^-?(?:\d+\.?\d*|\.\d+)$"#, options: .regularExpression) != nil else {
      return nil
    }
    return Double(text)
  }
}
