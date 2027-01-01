import Foundation
import Testing

@testable import KettuKit

/// A table's cells as the thread reads them.
struct TableCellsTests {
  /// Each body cell's text, row by row, with a formula as `$tex$`.
  private func cells(_ markdown: String) throws -> [[String]] {
    let options = AttributedString.MarkdownParsingOptions(
      interpretedSyntax: .full, failurePolicy: .returnPartiallyParsedIfPossible)
    let parsed = try AttributedString(markdown: MathMarkup.prepare(markdown), options: options)
    var rows: [Int: [Int: AttributedString]] = [:]
    for run in parsed.runs {
      var row: Int?
      var column = 0
      for component in run.presentationIntent?.components ?? [] {
        if case .tableRow(let index) = component.kind { row = index }
        if case .tableCell(let index) = component.kind { column = index }
      }
      guard let row else { continue }
      rows[row, default: [:]][column, default: AttributedString()].append(AttributedString(parsed[run.range]))
    }
    return rows.keys.sorted().map { row in
      rows[row]!.keys.sorted().map { column in
        TableCells.breakingLines(rows[row]![column]!).runs.reduce(into: "") { text, run in
          let piece = String(TableCells.breakingLines(rows[row]![column]!)[run.range].characters)
          text += MathMarkup.tex(piece).map { "$\($0)$" } ?? piece
        }
      }
    }
  }

  @Test(arguments: ["<br>", "<br/>", "<br />", "<BR>"])
  func breakTagBreaksTheLine(tag: String) throws {
    #expect(try cells("| a |\n|---|\n| 一\(tag)二 |") == [["一\n二"]])
  }

  @Test func codeKeepsItsBreakTag() throws {
    #expect(try cells("| a | b |\n|---|---|\n| `<br>` | <b>x |") == [["<br>", "<b>x"]])
  }

  @Test(arguments: [
    "$|x|$", "$P(A|B)$", "\\(|x|\\)", "$$|x|$$", "$a|b$",
  ])
  func mathKeepsItsPipes(math: String) throws {
    let tex = math.trimmingCharacters(in: CharacterSet(charactersIn: "$"))
      .replacingOccurrences(of: "\\(", with: "").replacingOccurrences(of: "\\)", with: "")
    #expect(try cells("| 式 | 值 |\n|---|---|\n| \(math) | 1 |") == [["$\(tex)$", "1"]])
    #expect(try cells("> | 式 | 值 |\n> |---|---|\n> | \(math) | 1 |") == [["$\(tex)$", "1"]])
  }

  @Test func mathInTheHeaderKeepsTheTable() throws {
    #expect(try cells("| $|x|$ | y |\n|---|---|\n| 1 | 2 |") == [["1", "2"]])
  }

  @Test(arguments: [
    ("| $5 | 100$ |", ["$5", "100$"]),
    ("| $5 | $10 |", ["$5", "$10"]),
    ("| $5|$x$ |", ["$5", "$x$"]),
  ])
  func moneyStaysInItsCells(row: String, expected: [String]) throws {
    #expect(try cells("| a | b |\n|---|---|\n\(row)") == [expected])
  }

  @Test(arguments: [
    "$|x|$ 和 a | b",
    "```\n| a |\n|---|\n| $|x|$ |\n```",
    "|x| 是 $|x|$\n\n---",
  ])
  func outsideATableNothingIsMasked(markdown: String) {
    #expect(!MathMarkup.prepare(markdown).contains("\\|"))
  }

  @Test(arguments: ["- $|x|$ | y", "1. $|x|$ | y", "+ a \\(b|c\\)"])
  func aListEndsTheTable(item: String) {
    let table = "| a | b |\n|---|---|\n| 1 | 2 |\n"
    #expect(MathMarkup.prepare(table + item) == MathMarkup.prepare(table) + MathMarkup.prepare(item))
  }

  @Test(.timeLimit(.minutes(1))) func longTableStaysLinear() {
    let table = "| a | b |\n|---|---|\n" + String(repeating: "| $|x|$ \\( ` $ | $5 |\n", count: 3000)
    #expect(!MathMarkup.prepare(table).isEmpty)
  }
}
