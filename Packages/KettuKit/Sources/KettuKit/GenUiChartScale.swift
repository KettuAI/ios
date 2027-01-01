/// The values a bar or line chart spans, always with zero, as the desktop's
/// `computeGenUiChartScale` reads them. Values that are not finite count as zero.
public struct GenUiChartScale: Equatable, Sendable {
  public private(set) var lowest: Double
  public private(set) var highest: Double

  public var hasNegative: Bool { lowest < 0 }

  public init(values: [Double]) {
    let finite = values.map(Self.finite)
    lowest = min(0, finite.min() ?? 0)
    highest = max(0, finite.max() ?? 0)
    // Nothing but zeros still needs a height to stand in.
    if lowest == 0, highest == 0 { highest = 1 }
  }

  /// Where a value sits in the plot: 0 at its top, 1 at its bottom.
  public func position(of value: Double) -> Double {
    // Halve only when the span overflows, so tiny nonzero values do not round to zero.
    let span = highest - lowest
    let ratio =
      span.isFinite
      ? (highest - Self.finite(value)) / span
      : (highest / 2 - Self.finite(value) / 2) / (highest / 2 - lowest / 2)
    return GeometrySafety.clamped(ratio, min: 0, max: 1)
  }

  /// A bar's length from the zero line in a plot `height` tall, never too short to be seen.
  public func barLength(of value: Double, height: Double, minimum: Double) -> Double {
    max(minimum, abs(position(of: value) - position(of: 0)) * height)
  }

  /// The room bars need above and below the zero line. Below is empty without negative values.
  public func barRoom(height: Double, minimum: Double) -> (above: Double, below: Double) {
    (
      barLength(of: highest, height: height, minimum: minimum),
      hasNegative ? barLength(of: lowest, height: height, minimum: minimum) : 0
    )
  }

  private static func finite(_ value: Double) -> Double { value.isFinite ? value : 0 }
}
