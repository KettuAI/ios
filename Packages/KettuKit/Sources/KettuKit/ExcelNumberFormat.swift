import Foundation

/// A number format as Excel writes one, such as `yyyy-mm-dd` or `[$€-407]#,##0`, read once and
/// applied to many cells. The text is what the computer's grid shows. A format with a part this
/// does not read, and a value it cannot show under it, give nil, so the cell keeps its plain number.
struct ExcelNumberFormat: Sendable {
  /// One section each for positive, negative and zero values; none when one of them is not read.
  private let sections: [Section]

  init(_ code: String) {
    // The text section, which has `@`, is not for numbers.
    let numeric = Self.split(code).prefix(3).filter { section in
      !(section?.contains { $0 == .code("@") } ?? false)
    }
    let read = numeric.compactMap { $0.flatMap(Section.init) }
    // A condition moves which values a section is for, so one unread section spoils them all.
    sections = read.count == numeric.count ? read : []
  }

  func string(_ value: Double) -> String? {
    guard !sections.isEmpty, value.isFinite else { return nil }
    let index = value < 0 && sections.count > 1 ? 1 : value == 0 && sections.count > 2 ? 2 : 0
    // A negative section writes its own sign, but has no date for a time before 1900 either.
    if value < 0, case .date = sections[index] { return nil }
    return sections[index].string(abs(value), negative: value < 0 && index == 0)
  }

  // MARK: Reading

  private enum Item: Equatable, Sendable {
    /// Quoted or escaped text, a currency symbol, or the space `_x` leaves.
    case literal(String)
    /// An unquoted character, which may be a code.
    case code(Character)
    /// `[h]`, `[mm]` or `[ss]`, the time passed in all.
    case elapsed(Character, Int)
    /// The language of a `[$…-409]` tag.
    case language(Language)
  }

  private enum Language: Equatable, Sendable {
    case english
    /// Another language, whose month names and separators are its own.
    case other(group: String, decimal: String)
    case unknown

    init(tag: Substring) {
      if tag.lowercased().hasPrefix("en") {
        self = .english
        return
      }
      guard let number = Int(tag, radix: 16) else {
        self = .unknown
        return
      }
      self =
        switch number & 0xFFFF {
        case 0x409, 0x809, 0xC09, 0x1009, 0x1409, 0x1809, 0x2009, 0x4009, 0x4809, 0xF400, 0xF800: .english
        case 0x404, 0x40D, 0x411, 0x412, 0x41E, 0x425, 0x439, 0x804, 0xC04, 0xC0A, 0x1004, 0x1404:
          .other(group: ",", decimal: ".")
        case 0x406, 0x407, 0x408, 0x40A, 0x410, 0x413, 0x416, 0x418, 0x41A, 0x41F, 0x421, 0x424, 0x42A, 0x80A, 0x813,
          0x816, 0xC07, 0x2C0A:
          .other(group: ".", decimal: ",")
        case 0x807, 0x810: .other(group: "'", decimal: ".")
        case 0x40C, 0x80C, 0xC0C, 0x100C: .other(group: "\u{202F}", decimal: ",")
        case 0x402, 0x405, 0x40B, 0x40E, 0x414, 0x415, 0x419, 0x41B, 0x41D, 0x422, 0x426, 0x427:
          .other(group: "\u{A0}", decimal: ",")
        default: .unknown
        }
    }
  }

  private static let colors: Set<String> = ["black", "blue", "cyan", "green", "magenta", "red", "white", "yellow"]

  /// Splits at `;` and reads quotes, escapes and brackets. Nil is a section with a part not read.
  private static func split(_ code: String) -> [[Item]?] {
    var sections: [[Item]?] = []
    var items: [Item] = []
    var readable = true
    var rest = Substring(code)
    while let character = rest.popFirst() {
      switch character {
      case ";":
        sections.append(readable ? items : nil)
        items = []
        readable = true
      case "\"":
        guard let end = rest.firstIndex(of: "\"") else { return [] }
        items.append(.literal(String(rest[..<end])))
        rest = rest[rest.index(after: end)...]
      case "\\", "_", "*":
        guard let next = rest.popFirst() else { return [] }
        // `*x` fills the column with x, which the computer's grid leaves out.
        if character != "*" { items.append(.literal(character == "_" ? " " : String(next))) }
      case "[":
        guard let end = rest.firstIndex(of: "]") else { return [] }
        let tag = rest[..<end]
        rest = rest[rest.index(after: end)...]
        let name = tag.lowercased()
        if tag.first == "$" {
          let dash = tag.lastIndex(of: "-")
          let symbol = tag[tag.index(after: tag.startIndex)..<(dash ?? tag.endIndex)]
          items.append(.literal(String(symbol)))
          if let dash { items.append(.language(Language(tag: tag[tag.index(after: dash)...]))) }
        } else if let unit = name.first, "hms".contains(unit), name.allSatisfy({ $0 == unit }) {
          items.append(.elapsed(unit, name.count))
        } else if !colors.contains(name), name.wholeMatch(of: /color ?[0-9]+/) == nil {
          // Conditions such as `[>100]`, and other digit systems.
          readable = false
        }
      default:
        items.append(.code(character))
      }
    }
    sections.append(readable ? items : nil)
    return sections.count > 4 ? [] : sections
  }

  /// Whether an unquoted character stands for itself.
  private static func isPlain(_ character: Character) -> Bool {
    if " $-+():!^&'~{}<>=£¥¢°·§±".contains(character) { return true }
    // Currency signs and East Asian text.
    return character.unicodeScalars.allSatisfy { $0.value >= 0x2000 }
  }

  // MARK: A section

  private enum Section: Sendable {
    case number(Number)
    case date([Part], Language)

    init?(_ items: [Item]) {
      var language = Language.english
      var rest: [Item] = []
      for item in items {
        if case .language(let tagged) = item { language = tagged } else { rest.append(item) }
      }
      guard language != .unknown else { return nil }
      let isDate = rest.contains { item in
        switch item {
        case .elapsed: true
        case .code(let c): "ymdhsYMDHS".contains(c)
        default: false
        }
      }
      if isDate {
        guard let parts = Part.read(rest) else { return nil }
        if language != .english && parts.contains(where: \.isWord) { return nil }
        self = .date(parts, language)
      } else {
        guard let number = Number(rest, language: language) else { return nil }
        self = .number(number)
      }
    }

    func string(_ value: Double, negative: Bool) -> String? {
      switch self {
      case .number(let number): number.string(value, negative: negative)
      case .date(let parts, _): Part.string(parts, value)
      }
    }
  }

  // MARK: Numbers

  private struct Number: Sendable {
    var prefix = ""
    var suffix = ""
    /// The placeholders before and after the decimal point: `0`, `#` or `?`.
    var whole: [Character] = []
    var fraction: [Character] = []
    var point = false
    var grouping = false
    var percent = false
    /// How many thousands the commas at the end divide by.
    var thousands = 0
    var group = ","
    var decimal = "."

    init?(_ items: [Item], language: Language) {
      if case .other(let group, let decimal) = language {
        self.group = group
        self.decimal = decimal
      }
      var core = ""
      var ended = false
      for item in items {
        switch item {
        case .code(let c) where "0#?.,".contains(c):
          // Digits with text between them, as in a phone number, are not read.
          guard !ended else { return nil }
          core.append(c)
        case .code(let c):
          guard c == "%" || ExcelNumberFormat.isPlain(c) else { return nil }
          percent = percent || c == "%"
          ended = !core.isEmpty
          if core.isEmpty { prefix.append(c) } else { suffix.append(c) }
        case .literal(let text):
          ended = !core.isEmpty
          if core.isEmpty { prefix += text } else { suffix += text }
        case .elapsed, .language:
          return nil
        }
      }
      guard !core.isEmpty else { return }
      guard core.first != "," else { return nil }
      while core.last == "," {
        core.removeLast()
        thousands += 1
      }
      if core.last == "." {
        core.removeLast()
        point = true
        while core.last == "," {
          core.removeLast()
          thousands += 1
        }
      }
      let halves = core.split(separator: ".", omittingEmptySubsequences: false)
      guard halves.count <= 2, halves.count == 1 || !point else { return nil }
      point = point || halves.count == 2
      grouping = halves[0].contains(",")
      whole = halves[0].filter { $0 != "," }.map { $0 }
      if halves.count == 2 { fraction = Array(halves[1]) }
      guard !whole.isEmpty || !fraction.isEmpty, !fraction.contains(","), !(grouping && whole.contains("?")) else {
        return nil
      }
    }

    func string(_ value: Double, negative: Bool) -> String? {
      // A section of text alone, such as `"-"`.
      guard !whole.isEmpty || !fraction.isEmpty else { return (negative ? "-" : "") + prefix + suffix }
      // Decimal rounds the digits as written, so 1.005 goes up as it does on the computer.
      guard value < 1e21, var exact = Decimal(string: "\(value)") else { return nil }
      if percent { exact *= 100 }
      for _ in 0..<thousands { exact /= 1000 }
      var rounded = Decimal()
      NSDecimalRound(&rounded, &exact, fraction.count, .plain)

      let halves = "\(rounded)".split(separator: ".")
      var digits = halves[0] == "0" ? "" : String(halves[0])
      for index in stride(from: whole.count - digits.count - 1, through: 0, by: -1) {
        if whole[index] == "0" { digits = "0" + digits }
        if whole[index] == "?" { digits = " " + digits }
      }
      if grouping {
        var grouped = ""
        for (index, digit) in digits.enumerated() {
          if index > 0 && (digits.count - index) % 3 == 0 { grouped += group }
          grouped.append(digit)
        }
        digits = grouped
      }

      var decimals = Array(halves.count == 2 ? halves[1] : "")
      decimals += Array(repeating: "0", count: max(0, fraction.count - decimals.count))
      // A zero at the end stays under `0`, turns to a space under `?` and goes under `#`.
      for index in fraction.indices.reversed() {
        guard decimals[index] == "0", fraction[index] != "0" else { break }
        if fraction[index] == "?" { decimals[index] = " " } else { decimals.remove(at: index) }
      }

      let sign = negative && rounded != 0 ? "-" : ""
      return sign + prefix + digits + (point ? decimal : "") + String(decimals) + suffix
    }
  }

  // MARK: Dates and times

  private enum Part: Sendable {
    case text(String)
    case year(Int)
    case month(Int)
    case day(Int)
    case hour(Int)
    case minute(Int)
    case second(Int)
    /// Digits of a second after the point.
    case fraction(Int)
    case elapsed(Character, Int)
    /// `AM/PM`, `am/pm` or `A/P`, which the computer writes alike.
    case half

    /// Whether it writes words, which differ by language.
    var isWord: Bool {
      switch self {
      case .month(let n), .day(let n): n > 2
      case .half: true
      default: false
      }
    }

    var followsDay: Bool {
      switch self {
      case .year, .month, .day, .half: true
      default: false
      }
    }

    private var isSecond: Bool {
      switch self {
      case .second, .elapsed("s", _): true
      default: false
      }
    }

    static func read(_ items: [Item]) -> [Part]? {
      var parts: [Part] = []
      var index = 0

      /// The unquoted characters from `index` on that pass, at most `limit`.
      func run(_ limit: Int, where matches: (Character) -> Bool) -> String {
        var found = ""
        while found.count < limit, index < items.count, case .code(let c) = items[index], matches(c) {
          found.append(c)
          index += 1
        }
        return found
      }

      while index < items.count {
        switch items[index] {
        case .literal(let text):
          parts.append(.text(text))
          index += 1
        case .elapsed(let unit, let count):
          parts.append(.elapsed(unit, count))
          index += 1
        case .language:
          return nil
        case .code(let c):
          let letter = Character(c.lowercased())
          if "ymdhs".contains(letter) {
            let count = run(.max) { Character($0.lowercased()) == letter }.count
            switch letter {
            case "y": parts.append(.year(count))
            case "m": parts.append(.month(count))
            case "d": parts.append(.day(count))
            case "h": parts.append(.hour(count))
            default: parts.append(.second(count))
            }
          } else if letter == "a" {
            let rest = items[index...].prefix(5).reduce(into: "") { text, item in
              if case .code(let c) = item { text.append(c) }
            }
            guard let mark = ["AM/PM", "am/pm", "A/P"].first(where: rest.hasPrefix) else { return nil }
            parts.append(.half)
            index += mark.count
          } else if c == ".", parts.last?.isSecond == true {
            index += 1
            let zeros = run(4) { $0 == "0" }.count
            guard zeros <= 3 else { return nil }
            parts.append(zeros == 0 ? .text(".") : .fraction(zeros))
          } else {
            guard "/,.T".contains(c) || ExcelNumberFormat.isPlain(c) else { return nil }
            parts.append(.text(String(c)))
            index += 1
          }
        }
      }
      return minutes(parts)
    }

    /// `m` and `mm` are minutes after hours or seconds, and before seconds.
    private static func minutes(_ parts: [Part]) -> [Part] {
      var result = parts
      let fields = parts.indices.filter { index in
        switch parts[index] {
        case .text, .half, .fraction: false
        default: true
        }
      }
      for (position, index) in fields.enumerated() {
        guard case .month(let count) = parts[index], count <= 2 else { continue }
        let before =
          if position > 0 {
            switch parts[fields[position - 1]] {
            case .hour, .second, .elapsed: true
            default: false
            }
          } else { false }
        let after = position + 1 < fields.count && parts[fields[position + 1]].isSecond
        if before || after { result[index] = .minute(count) }
      }
      return result
    }

    static func string(_ parts: [Part], _ value: Double) -> String? {
      // Excel's last day is 31 December 9999.
      guard value < 2_958_466 else { return nil }
      var places = 0
      for case .fraction(let count) in parts { places = max(places, count) }
      let perSecond = [1, 10, 100, 1000][places]
      let ticks = Int((value * 86_400 * Double(perSecond)).rounded())
      let total = ticks / perSecond
      let clock = total % 86_400
      // Rounding up to midnight would leave the day or AM/PM behind, as it does on the computer.
      if total / 86_400 != Int(value) && parts.contains(where: \.followsDay) { return nil }
      // The same at noon.
      let half = (Int(value * 86_400) % 86_400) / 43_200
      let hour = clock / 3600
      let serial = Int(value)
      let date = calendarDate(serial)
      // Excel counts 1 January 1900 as a Sunday.
      let weekday = (serial + 6) % 7
      let twelve = parts.contains { if case .half = $0 { true } else { false } }
      if twelve && half != hour / 12 { return nil }

      func padded(_ number: Int, _ width: Int) -> String {
        let digits = String(number)
        return String(repeating: "0", count: max(0, width - digits.count)) + digits
      }

      return parts.map { part in
        switch part {
        case .text(let text): text
        case .year(let n): n > 2 ? String(date.year) : padded(date.year % 100, 2)
        case .month(let n):
          switch n {
          case 1, 2: padded(date.month, n)
          case 3: String(months[date.month - 1].prefix(3))
          case 5: String(months[date.month - 1].prefix(1))
          default: months[date.month - 1]
          }
        case .day(let n):
          switch n {
          case 1, 2: padded(date.day, n)
          case 3: String(weekdays[weekday].prefix(3))
          default: weekdays[weekday]
          }
        case .hour(let n): padded(twelve ? (hour + 11) % 12 + 1 : hour, min(n, 2))
        case .minute(let n): padded(clock / 60 % 60, n)
        case .second(let n): padded(clock % 60, min(n, 2))
        case .fraction(let n): "." + padded(ticks % perSecond, places).prefix(n)
        case .elapsed(let unit, let n): padded(unit == "h" ? total / 3600 : unit == "m" ? total / 60 : total, n)
        case .half: hour < 12 ? "AM" : "PM"
        }
      }.joined()
    }

    private static let months = [
      "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November",
      "December",
    ]
    private static let weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

    /// The day a serial number stands for. Excel has a 29 February 1900, day 60, which never was.
    private static func calendarDate(_ serial: Int) -> (year: Int, month: Int, day: Int) {
      if serial == 0 { return (1900, 1, 0) }
      if serial == 60 { return (1900, 2, 29) }
      var calendar = Calendar(identifier: .gregorian)
      calendar.timeZone = .gmt
      // 25569 is the serial number of 1 January 1970.
      let days = serial - (serial < 60 ? 25_568 : 25_569)
      let parts = calendar.dateComponents(
        [.year, .month, .day], from: Date(timeIntervalSince1970: Double(days) * 86_400))
      return (parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
  }
}

/// Formats already read, so a grid does not read one again for every cell it draws.
final class ExcelNumberFormats: Sendable {
  private final class Entry {
    let format: ExcelNumberFormat
    init(_ format: ExcelNumberFormat) { self.format = format }
  }

  static let shared = ExcelNumberFormats()

  // NSCache is safe to use from any thread.
  nonisolated(unsafe) private let cache = NSCache<NSString, Entry>()

  subscript(code: String) -> ExcelNumberFormat {
    if let entry = cache.object(forKey: code as NSString) { return entry.format }
    let format = ExcelNumberFormat(code)
    cache.setObject(Entry(format), forKey: code as NSString)
    return format
  }
}
