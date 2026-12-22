import Foundation

extension String {
  /// Words that agree with their number, `^[\(count) line](inflect: true)`, as a plain string. A
  /// string made with `localized:` leaves the mark-up standing.
  init(inflected key: String.LocalizationValue) {
    self = String(AttributedString(localized: key).characters)
  }
}
