import Foundation

/// Text that looks like a credential, as the computers tell one. The address of a picture in a
/// reply that holds one is not asked for by itself.
enum SecretShapes {
  private struct Shape {
    let pattern: NSRegularExpression
    /// Real keys and tokens mix letters and digits; words joined by dashes do not.
    var mixed = false

    init(_ pattern: String, ignoringCase: Bool = false, mixed: Bool = false) {
      // A bad pattern is a mistake in this file, which the tests run into.
      self.pattern = try! NSRegularExpression(pattern: pattern, options: ignoringCase ? [.caseInsensitive] : [])
      self.mixed = mixed
    }
  }

  /// Word edges of ASCII words: `\b` takes the letters of every script for a word's, so a key right
  /// behind a Chinese character would have none.
  private static let start = "(?<![A-Za-z0-9_])"
  private static let end = "(?![A-Za-z0-9_])"

  private static let shapes: [Shape] = [
    Shape("-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----"),
    Shape(start + "sk-[A-Za-z0-9_-]{20,}", mixed: true),
    Shape(start + "(?:gh[opsur]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})"),
    Shape(start + "xox[abpr]-[A-Za-z0-9-]{10,}"),
    Shape(start + "(?:AKIA|ASIA)[0-9A-Z]{16}" + end),
    Shape(start + "AIza[0-9A-Za-z_-]{35}"),
    Shape(start + "glpat-[A-Za-z0-9_-]{20,}"),
    // The header's bound keeps a long run of `eyJ` without a dot from taking quadratic time.
    Shape(start + "eyJ[A-Za-z0-9_-]{8,1024}\\.eyJ[A-Za-z0-9_-]{8,}\\."),
    Shape(start + "Bearer\\s+([A-Za-z0-9._~+/-]{20,})", mixed: true),
    Shape(
      start
        + "[A-Za-z_]*(?:password|passwd|secret|token|api[_-]?key)[\"']?\\s*[:=]\\s*[\"'`]?([A-Za-z0-9._~+/-]{12,})",
      ignoringCase: true, mixed: true),
  ]

  /// Whether the text seems to hold a key, a token or a password.
  static func found(in text: String) -> Bool {
    let value = text as NSString
    let whole = NSRange(location: 0, length: value.length)
    return shapes.contains { shape in
      shape.pattern.matches(in: text, range: whole).contains { match in
        guard shape.mixed else { return true }
        let said = value.substring(with: match.range(at: match.numberOfRanges - 1)).unicodeScalars
        return said.contains { ("0"..."9").contains($0) }
          && said.contains { ("a"..."z").contains($0) || ("A"..."Z").contains($0) }
      }
    }
  }
}
