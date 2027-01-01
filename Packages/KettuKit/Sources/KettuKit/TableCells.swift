import Foundation

/// The desktop's rules for a GFM table's cells (`markdown-table-math.ts`): a `|` inside inline math
/// does not end the cell, and `<br>` breaks the line.
public enum TableCells {
  /// Stands in for a `|` of a table's math while `MathMarkup` reads the formula.
  static let pipeMask: Character = "\u{E001}"

  /// `lines` with the pipes of inline math in table rows masked.
  static func maskingMathPipes(_ lines: [String]) -> [String] {
    var out = lines
    var fence: MathMarkup.FenceMarker?
    var header: (index: Int, depth: Int)?
    var table: (columns: Int, depth: Int)?
    for (index, line) in lines.enumerated() {
      if let open = fence {
        if MathMarkup.closesFence(line, opening: open) { fence = nil }
        continue
      }
      let (depth, content) = unquoted(line)
      if let open = MathMarkup.openingFence(line, allowListPrefix: true) {
        fence = open
        (header, table) = (nil, nil)
        continue
      }
      if content.allSatisfy(\.isWhitespace) {
        (header, table) = (nil, nil)
        continue
      }
      if let open = table {
        let text = content.drop(while: { $0 == " " })
        let listed = content.count - text.count < 4 && text.prefixMatch(of: /(?:[-*+]|[0-9]{1,9}[.)])[ \t]/) != nil
        if open.depth == depth, !text.hasPrefix("#"), !listed {
          out[index] = masked(line, columns: open.columns, isHeader: false)
          continue
        }
        table = nil
      }
      if let above = header, above.depth == depth, let columns = delimiterColumns(content) {
        let row = masked(lines[above.index], columns: columns, isHeader: true)
        if cellCount(unquoted(row).content) == columns {
          out[above.index] = row
          table = (columns, depth)
          header = nil
          continue
        }
      }
      header = (index, depth)
    }
    return out
  }

  /// A cell's text with each `<br>` as a line break; code keeps its own.
  public static func breakingLines(_ cell: AttributedString) -> AttributedString {
    var out = AttributedString()
    for run in cell.runs {
      var piece = AttributedString(cell[run.range])
      if run.inlinePresentationIntent?.contains(.inlineHTML) == true {
        let html = String(piece.characters)
        let broken = html.replacing(/(?i)<br\s*\/?>/, with: "\n")
        if broken != html {
          var attributes = run.attributes
          attributes.inlinePresentationIntent?.remove(.inlineHTML)
          piece = AttributedString(broken, attributes: attributes)
        }
      }
      out.append(piece)
    }
    return out
  }

  private static func unquoted(_ line: String) -> (depth: Int, content: Substring) {
    var rest = line[...]
    var depth = 0
    while true {
      let marked = rest.drop(while: { $0 == " " })
      guard rest.count - marked.count < 4, marked.first == ">" else { return (depth, rest) }
      rest = marked.dropFirst()
      if rest.first == " " { rest = rest.dropFirst() }
      depth += 1
    }
  }

  /// How many columns a delimiter row such as `|:--|--:|` sets, or nil when `content` is not one.
  private static func delimiterColumns(_ content: Substring) -> Int? {
    var inner = content.trimmingCharacters(in: .whitespaces)[...]
    guard inner.contains("|") || inner.contains(":") else { return nil }
    if inner.hasPrefix("|") { inner = inner.dropFirst() }
    if inner.hasSuffix("|") { inner = inner.dropLast() }
    let cells = inner.split(separator: "|", omittingEmptySubsequences: false)
    guard cells.allSatisfy({ $0.wholeMatch(of: /[ \t]*:?-+:?[ \t]*/) != nil }) else { return nil }
    return cells.count
  }

  private static func cellCount(_ content: Substring) -> Int {
    let trimmed = Array(content.trimmingCharacters(in: .whitespaces))
    guard !trimmed.isEmpty, trimmed != ["|"] else { return 0 }
    var pipes: [Int] = []
    var i = 0
    while i < trimmed.count {
      if trimmed[i] == "\\", i + 1 < trimmed.count, trimmed[i + 1] == "\\" || trimmed[i + 1] == "|" {
        i += 1
      } else if trimmed[i] == "|" {
        pipes.append(i)
      }
      i += 1
    }
    var inner = pipes[...]
    if inner.first == 0 { inner = inner.dropFirst() }
    if inner.last == trimmed.count - 1 { inner = inner.dropLast() }
    return inner.count + 1
  }

  // MARK: - One row's math

  private struct Span {
    var start: Int
    var pipes: [Int]
    /// The text between single dollars, which may be two amounts of money instead.
    var dollarBody: String?
  }

  private static func masked(_ line: String, columns: Int, isHeader: Bool) -> String {
    guard line.contains("|"), line.contains("$") || line.contains("\\(") || line.contains("\\[") else { return line }
    let content = unquoted(line).content
    let cells = cellCount(content)
    var chars = Array(line)
    var chosen: [Int] = []
    var money: [[Int]] = []
    /// The opening `$` of a pair that stays money, escaped so nothing reads it as math.
    var literal: [Int] = []
    let spans = mathSpans(chars)
    // A header with no pipe to spare has no math to join.
    for span in spans where !isHeader || cells > columns {
      guard let body = span.dollarBody else {
        chosen += span.pipes
        continue
      }
      if body.isEmpty {
        continue
      } else if looksLikeMoney(body) {
        money.append(span.pipes)
      } else if cells > columns || looksLikeMath(body) {
        chosen += span.pipes
      }
    }
    // Amounts such as `$2 | 6$` join only while the row has pipes to spare.
    var excess = cells - chosen.count - columns
    for pipes in money where excess >= pipes.count {
      chosen += pipes
      excess -= pipes.count
    }
    for index in chosen { chars[index] = pipeMask }
    let joined = Set(chosen)
    for span in spans where span.dollarBody != nil && joined.isDisjoint(with: span.pipes) {
      literal.append(span.start)
    }
    for index in literal.sorted(by: >) { chars.insert("\\", at: index) }
    return String(chars)
  }

  /// The closed math spans of a row that hold a `|`; code is passed over.
  private static func mathSpans(_ chars: [Character]) -> [Span] {
    var spans: [Span] = []
    func at(_ index: Int) -> Character? { chars.indices.contains(index) ? chars[index] : nil }
    func isSpace(_ ch: Character?) -> Bool { ch == " " || ch == "\t" }
    /// Looks from `start` for where `closes` ends the span; nil when code or the row's end does first.
    func scan(from start: Int, closes: (Int, [Int]) -> Int?) -> (end: Int, pipes: [Int])? {
      var pipes: [Int] = []
      var j = start
      while j < chars.count, chars[j] != "`" {
        if let end = closes(j, pipes) { return end < 0 ? nil : (end, pipes) }
        if chars[j] == "\\" {
          if at(j + 1) != "`" { j += 1 }
        } else if chars[j] == "|" {
          pipes.append(j)
        }
        j += 1
      }
      return nil
    }
    var i = 0
    while i < chars.count {
      let ch = chars[i]
      if ch == "\\" {
        if let next = at(i + 1), next == "(" || next == "[" {
          let closer: Character = next == "(" ? ")" : "]"
          if let found = scan(
            from: i + 2, closes: { j, _ in chars[j] == "\\" && at(j + 1) == closer ? j + 2 : nil })
          {
            spans.append(Span(start: i, pipes: found.pipes))
            i = found.end
            continue
          }
        }
        i += 2
      } else if ch == "`" {
        var length = 1
        while at(i + length) == "`" { length += 1 }
        var j = i + length
        var end = i + length
        // A `|` ends the cell before it can end the code.
        while j < chars.count, chars[j] != "|" {
          if chars[j] == "`" {
            var closing = 1
            while at(j + closing) == "`" { closing += 1 }
            j += closing
            if closing == length {
              end = j
              break
            }
          } else {
            j += chars[j] == "\\" ? 2 : 1
          }
        }
        i = end
      } else if ch == "$", at(i + 1) == "$" {
        if at(i + 2) != "$",
          let found = scan(from: i + 2, closes: { j, _ in chars[j] == "$" && at(j + 1) == "$" ? j + 2 : nil })
        {
          spans.append(Span(start: i, pipes: found.pipes))
          i = found.end
        } else {
          while at(i) == "$" { i += 1 }
        }
      } else if ch == "$", let next = at(i + 1), !isSpace(next), next != "`" {
        var laterFormula: [Int]?
        let found = scan(from: i + 1) { j, pipes in
          guard chars[j] == "$" else { return nil }
          if isSpace(at(j - 1)) || at(j + 1) == "$" || at(j + 1)?.isNumber == true { return -1 }
          // This `$` opens a later cell's own formula: the earlier one was money.
          if !pipes.isEmpty, at(j - 1) == "|", let after = at(j + 1), !isSpace(after),
            chars[(j + 1)...].prefix(while: { $0 != "|" && $0 != "`" }).contains("$")
          {
            laterFormula = pipes
            return -1
          }
          return j + 1
        }
        if let found {
          spans.append(Span(start: i, pipes: found.pipes, dollarBody: String(chars[(i + 1)..<(found.end - 1)])))
          i = found.end
        } else {
          if let laterFormula { spans.append(Span(start: i, pipes: laterFormula, dollarBody: "")) }
          i += 1
        }
      } else {
        i += 1
      }
    }
    return spans.filter { !$0.pipes.isEmpty }
  }

  private static let mathSigns: Set<Character> = Set("\\=<>^_(){}[]+*/")

  private static func looksLikeMoney(_ body: String) -> Bool {
    guard !body.contains(where: mathSigns.contains), let pipe = body.firstIndex(of: "|") else { return false }
    let before = body[..<pipe]
    let after = body[body.index(after: pipe)...]
    return before.wholeMatch(of: /[0-9][0-9,]*(\.[0-9]+)?[kKmMbB%]?[ \t]+/) != nil
      && (after.first == " " || after.first == "\t")
  }

  private static func looksLikeMath(_ body: String) -> Bool {
    if body.contains(where: mathSigns.contains) { return true }
    let trimmed = body.trimmingCharacters(in: .whitespaces)
    if trimmed.hasPrefix("|") || trimmed.hasSuffix("|") { return true }
    let chars = Array(body)
    return chars.indices.contains { i in
      chars[i] == "|" && i > 0 && i + 1 < chars.count && !chars[i - 1].isWhitespace && !chars[i + 1].isWhitespace
    }
  }
}
