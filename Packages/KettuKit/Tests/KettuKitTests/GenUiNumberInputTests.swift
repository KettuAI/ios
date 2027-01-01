import Foundation
import Testing

@testable import KettuKit

@Suite struct GenUiNumberInputTests {
  private let us = Locale(identifier: "en_US")
  private let de = Locale(identifier: "de_DE")
  private let fr = Locale(identifier: "fr_FR")

  @Test func allowsNegativeMatchesMinBound() {
    #expect(GenUiNumberInput.allowsNegative(min: nil) == true)
    #expect(GenUiNumberInput.allowsNegative(min: -10) == true)
    #expect(GenUiNumberInput.allowsNegative(min: 0) == false)
    #expect(GenUiNumberInput.allowsNegative(min: 10) == false)
  }

  @Test func parsesStandardAndNegativeAndClamps() {
    #expect(GenUiNumberInput.parse("25", locale: us, min: 10, max: 100) == 25)
    #expect(GenUiNumberInput.parse("2", locale: us, min: 10, max: 100) == 10)
    #expect(GenUiNumberInput.parse("250", locale: us, min: 10, max: 100) == 100)
    #expect(GenUiNumberInput.parse("1.", locale: us) == 1)
    #expect(GenUiNumberInput.parse("1.5", locale: us) == 1.5)
    #expect(GenUiNumberInput.parse("-5", locale: us, min: -50, max: 50) == -5)
    #expect(GenUiNumberInput.parse("\u{2212}7.25", locale: us, min: -50, max: 50) == -7.25)
    #expect(GenUiNumberInput.parse("1,234.5", locale: us) == 1234.5)
    #expect(GenUiNumberInput.parse("-0", locale: us) == 0)
    #expect(GenUiNumberInput.parse("-12,34,567", locale: us) == -1_234_567)
    for raw in ["1.2,3", "1,,2", "1,2", ",123", "1234,567"] {
      #expect(GenUiNumberInput.parse(raw, locale: us) == nil, "\(raw)")
    }
    for value in [1e-100, -2.5e20, 1e16] {
      #expect(GenUiNumberInput.parse(GenUiValue.formatNumber(value), locale: us) == value)
    }
  }

  @Test func parsesLocalizedDecimalComma() {
    #expect(GenUiNumberInput.parse("1,5", locale: de) == 1.5)
    #expect(GenUiNumberInput.parse("1,", locale: de) == 1)
    #expect(GenUiNumberInput.parse("-12,75", locale: de, min: -50, max: 50) == -12.75)
    #expect(GenUiNumberInput.parse("1.234,5", locale: de) == 1234.5)
    #expect(GenUiNumberInput.parse("1.5", locale: de) == 1.5)
    #expect(GenUiNumberInput.parse("1\u{00A0}234,5", locale: fr) == 1234.5)
  }

  @Test func rejectsEmptyIncompleteAndNonNumericInput() {
    for raw in ["", "   ", "-", ".", ",", "-.", "-,", "abc", "1..2", "nan", "inf", "1e5"] {
      #expect(GenUiNumberInput.parse(raw, locale: us) == nil)
      #expect(GenUiNumberInput.parse(raw, locale: de) == nil)
    }
  }
}
