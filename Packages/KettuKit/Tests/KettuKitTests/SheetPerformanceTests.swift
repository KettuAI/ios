import Foundation
import Testing

@testable import KettuKit

@Suite struct SheetPerformanceTests {
  @Test func formatCellValueMatchesPreviousOutput() {
    let cases: [(CellValue, String?, String)] = [
      (.empty, nil, ""),
      (.string("hello"), "$#,##0.00", "hello"),
      (.bool(true), nil, "TRUE"),
      (.bool(false), "0.0%", "FALSE"),
      (.number(1250.5), "$#,##0.00", "$1,250.50"),
      (.number(-1250.5), "$#,##0.00", "-$1,250.50"),
      (.number(1250), "$#,##0;($#,##0);\"-\"", "$1,250"),
      (.number(100), "¥#,##0", "¥100"),
      (.number(99.95), "€#,##0.00", "€99.95"),
      (.number(42), "£0", "£42"),
      (.number(1234.5), "\"USD \"#,##0.00", "USD 1,234.50"),
      (.number(0.425), "0.0%", "42.5%"),
      (.number(0.4256), "0%", "42.56%"),
      (.number(-0.12345), "0%", "-12.34%"),
      (.number(1234567), "#,##0", "1,234,567"),
      (.number(1234.56789), "0.####", "1234.5679"),
      (.number(1234.5), "0.##", "1234.50"),
      (.number(5), "0.00", "5.00"),
      (.number(12), "0", "12"),
      (.number(3.141592), "general", "3.1416"),
      (.number(42), nil, "42"),
      (.number(42.5), "", "42.5"),
      (.number(.infinity), "$#,##0.00", "inf"),
      (.number(.nan), "0.0%", "nan"),
      (.number(1_000_000_000_000_000), "#,##0", "1,000,000,000,000,000"),
    ]
    for (value, format, expected) in cases {
      #expect(
        Workbook.formatCellValue(value, format: format) == expected,
        "\(value) with format \(String(describing: format))")
    }
  }

  @Test func resolveSheetBoundsCellsWhileKeepingFullRangeAndFirstPopulated() {
    var cells: [String: CellInput] = [:]
    cells["A1"] = .scalar(.string("Header"))
    cells["C5"] = .object(value: .number(42.5), formula: nil, style: .inline(CellStyle(format: "$#,##0.00")))
    // Past both render caps (500 x 64)
    cells["BR1201"] = .scalar(.number(99))
    cells["A600"] = .object(value: nil, formula: "=A1", style: nil)
    // Style-only cell past cap should not extend usedRange or set firstPopulatedCell.
    cells["ZZ2000"] = .object(value: nil, formula: nil, style: .inline(CellStyle(bold: true)))

    let sheet = WorkbookSheet(
      name: "Big",
      cells: cells,
      merges: ["A1:B2", "BS1202:BT1203"],
      formats: [SheetFormat(range: "A1:BZ1300", style: .inline(CellStyle(fill: "#EEEEEE")))])
    let workbook = Workbook(sheets: [sheet])

    let full = workbook.resolveCells(in: sheet)
    let fullRange = Workbook.usedRange(of: full, merges: sheet.merges)
    let fullFirst = full.first { !$0.value.isEmpty || $0.formula != nil }.map { CellAt(row: $0.row, col: $0.col) }

    let bounded = workbook.resolveSheet(sheet, maxRows: 500, maxCols: 64)
    #expect(bounded.usedRange == fullRange)
    #expect(bounded.usedRange == CellRange(r1: 0, c1: 0, r2: 1202, c2: 71))
    #expect(bounded.firstPopulatedCell == fullFirst)
    #expect(bounded.firstPopulatedCell == CellAt(row: 0, col: 0))
    #expect(bounded.cells.allSatisfy { $0.row < 500 && $0.col < 64 })
    #expect(bounded.cells.count == 500 * 64)

    // Sheet whose only populated cell is past the render cap.
    let sparseSheet = WorkbookSheet(
      name: "Sparse",
      cells: ["Z1000": .scalar(.string("Far"))],
      formats: [SheetFormat(range: "Z600:Z2000", style: .inline(CellStyle(bold: true)))])
    let sparseBook = Workbook(sheets: [sparseSheet])
    let sparse = sparseBook.resolveSheet(sparseSheet, maxRows: 500, maxCols: 64)
    #expect(sparse.cells.isEmpty)
    #expect(sparse.usedRange == CellRange(r1: 0, c1: 0, r2: 999, c2: 25))
    #expect(sparse.firstPopulatedCell == CellAt(row: 999, col: 25))
    let far = sparseBook.resolveCell(CellAt(row: 999, col: 25), in: sparseSheet)
    #expect(far?.displayText == "Far")
    #expect(far?.style.bold == true)
    #expect(sparseBook.resolveCell(CellAt(row: 0, col: 0), in: sparseSheet) == nil)
  }

  @Test func sheetCacheReusesUnchangedAndRebuildsOnSwitchOrUpdate() {
    let sheet0 = WorkbookSheet(name: "One", cells: ["A1": .scalar(.string("v1"))])
    let sheet1 = WorkbookSheet(name: "Two", cells: ["A1": .scalar(.string("other"))])
    let book1 = Workbook(sheets: [sheet0, sheet1])

    let cache = SheetCache<String>()
    var builds = 0
    let build: (WorkbookSheet) -> String = { sheet in
      builds += 1
      let val = sheet.cells["A1"]
      if case .scalar(.string(let s)) = val { return "\(sheet.name):\(s)#\(builds)" }
      return "\(sheet.name)#\(builds)"
    }

    // Initial build
    #expect(cache.value(for: book1, sheetIndex: 0, build: build) == "One:v1#1")
    #expect(builds == 1)

    // Same workbook copy & sheet index reuses cached value.
    let book1Copy = book1
    #expect(cache.value(for: book1Copy, sheetIndex: 0, build: build) == "One:v1#1")
    #expect(builds == 1)

    // Switching sheet index rebuilds.
    #expect(cache.value(for: book1, sheetIndex: 1, build: build) == "Two:other#2")
    #expect(builds == 2)

    // Updating workbook content rebuilds.
    var book2 = book1
    book2.sheets[1].cells["A1"] = .scalar(.string("v2"))
    #expect(cache.value(for: book2, sheetIndex: 1, build: build) == "Two:v2#3")
    #expect(builds == 3)

    // Empty workbook / out-of-range index returns nil.
    let emptyBook = Workbook(sheets: [])
    #expect(cache.value(for: emptyBook, sheetIndex: 0, build: build) == nil)
    #expect(builds == 3)
  }
}
