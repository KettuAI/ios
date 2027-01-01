import Foundation
import Testing

@testable import KettuKit

/// The expected texts are what the computer's grid shows: `numfmt` in Univer 1.6.3, locale `en`.
@Suite struct ExcelNumberFormatTests {
  private func shown(_ value: Double, _ format: String) -> String {
    Workbook.formatCellValue(.number(value), format: format)
  }

  private func expect(_ cases: [(Double, String, String)], sourceLocation: SourceLocation = #_sourceLocation) {
    for (value, format, text) in cases {
      #expect(shown(value, format) == text, "\(value) as \(format)", sourceLocation: sourceLocation)
    }
  }

  @Test func datesAndTimes() {
    expect([
      (45000, "yyyy-mm-dd", "2023-03-15"), (0.5, "h:mm", "12:00"), (45000.75, "m/d/yy h:mm AM/PM", "3/15/23 6:00 PM"),
      (45000.5, "mmm d, yyyy", "Mar 15, 2023"), (45000, "mmmm dddd ddd mmmmm", "March Wednesday Wed M"),
      (45000, "yyyy\"年\"m\"月\"d\"日\"", "2023年3月15日"), (45000, "[$-409]d-mmm-yy", "15-Mar-23"),
      (45000.5, "yyyy-mm-ddThh:mm", "2023-03-15T12:00"), (0, "h:mm A/P", "12:00 AM"), (0.75, "h A/P", "6 PM"),
      (45000, "mm/dd/yyyy;@", "03/15/2023"), (45000, "[$-40C]d/m/yyyy", "15/3/2023"),
    ])
  }

  @Test func monthOrMinute() {
    expect([
      (0.0423, "mm:ss", "00:55"), (0.5, "h mm", "12 00"), (45000, "d m h", "15 3 0"), (45000, "m", "3"),
      (0.5, "ss m", "00 0"), (45000, "yyyy,mm", "2023,03"),
    ])
  }

  @Test func elapsedTimeAndRounding() {
    expect([
      (1.5, "[h]:mm:ss", "36:00:00"), (1.5, "[m]", "2160"), (1.99999999, "[h]:mm", "48:00"),
      (45000 + 59.6 / 86400, "h:mm", "0:01"), (45000 + 59.4 / 86400, "h:mm", "0:00"),
      (45000 + 0.996 / 86400, "ss.00", "01.00"), (0.5, "hh:mm:ss.00", "12:00:00.00"),
    ])
  }

  @Test func theFebruary1900HasButNeverHad() {
    expect([
      (0, "yyyy-mm-dd", "1900-01-00"), (1, "dddd yyyy-mm-dd", "Sunday 1900-01-01"), (59, "yyyy-mm-dd", "1900-02-28"),
      (60, "yyyy-mm-dd", "1900-02-29"), (61, "yyyy-mm-dd", "1900-03-01"),
    ])
  }

  @Test func textCurrencyAndScale() {
    expect([
      (1_234_567, "¥#,##0,", "¥1,235"), (12, "0\" kg\"", "12 kg"), (5, "[$€-407]#,##0", "€5"),
      (1_234_567, "[$€-407]#,##0.00", "€1.234.567,00"), (1234.5, "#,##0.00 [$€-40C]", "1\u{202F}234,50 €"),
      (5, "[$CHF-807] 0", "CHF 5"), (5, "[$USD] 0", "USD 5"), (12, "0\\k\\g", "12kg"), (5, "0元", "5元"),
      (1_234_567, "#,##0,,\"M\"", "1M"), (1_234_567, "0.0,\"k\"", "1234.6k"), (1200, "_($* #,##0.00_)", " $1,200.00 "),
    ])
  }

  @Test func sections() {
    let accounting = #"_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)"#
    expect([
      (-1200, accounting, " $(1,200.00)"), (0, accounting, " $-   "), (1200, accounting, " $1,200.00 "),
      (-1234.5, #"#,##0.00;(#,##0.00);"-""#, "(1,234.50)"), (0, #"#,##0.00;(#,##0.00);"-""#, "-"),
      (-5, "$#,##0;[Red]-$#,##0", "-$5"), (-5, "0;0", "5"), (-5, "$0", "-$5"), (-0.001, "0.00", "0.00"),
      (-5, "0;\"neg\"", "neg"), (-5, "0;@", "-5"), (-5, ";;;", ""),
    ])
  }

  @Test func digits() {
    expect([
      (0.425, "0.0%", "42.5%"), (1250.5, "$#,##0.00", "$1,250.50"), (1.005, "0.00", "1.01"), (-2.5, "0", "-3"),
      (5, "00000", "00005"), (1234, "000,000", "001,234"), (5, "0.##", "5."), (0.5, "#.00", ".50"), (0, "#", ""),
      (1234.5678, "#,##0.##", "1,234.57"),
    ])
  }

  @Test func whatIsNotReadShowsThePlainNumber() {
    let formats = [
      "General", "@", "0.00E+00", "# ?/?", "[>100]0;0.0", "000-00-0000", "0 kg", "[DBNum1]yyyy", "[$-804]dddd",
      "[$-407]mmm", "[$-401]#,##0", "yyyy0", "\"unterminated", "0\\", "[x]0",
    ]
    for format in formats {
      #expect(shown(45000, format) == "45000", "\(format)")
    }
    #expect(shown(-1, "yyyy-mm-dd") == "-1")
    #expect(shown(-45000, "yyyy-mm-dd;yyyy-mm-dd") == "-45000")
    #expect(shown(-5, "[>100]0;0.0") == "-5")
    // Within half a second of midnight or noon.
    #expect(shown(45000.999999, "yyyy-mm-dd h:mm") == "45000.999999")
    #expect(shown(45000.499999, "h:mm AM/PM") == "45000.499999")
    #expect(shown(2_958_466, "yyyy-mm-dd") == "2958466")
    #expect(shown(0.5, "0.00E+00") == "0.5")
  }
}
