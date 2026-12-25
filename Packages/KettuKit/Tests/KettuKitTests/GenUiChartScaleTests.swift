import Testing

@testable import KettuKit

/// The cases of the desktop's `genui-chart.test.ts`.
@Suite struct GenUiChartScaleTests {
  @Test(
    arguments: [
      ([10, 25, 40], 0, 40),
      ([-14.19, -25.05, -36.32, -0.21], -36.32, 0),
      ([42.5, -18.2, 58.4, -31.6], -31.6, 58.4),
      ([-0.02, 0.01], -0.02, 0.01),
      ([0.01, 0.05], 0, 0.05),
      ([0, -0.0, 0], 0, 1),
      ([], 0, 1),
      ([.nan, .infinity, -5], -5, 0),
      ([.nan, -.infinity], 0, 1),
    ] as [([Double], Double, Double)])
  func spansTheDataAndZero(values: [Double], lowest: Double, highest: Double) {
    let scale = GenUiChartScale(values: values)
    #expect(scale.lowest == lowest)
    #expect(scale.highest == highest)
    #expect(scale.hasNegative == (lowest < 0))
  }

  @Test func putsZeroBetweenTheTwoSides() {
    let scale = GenUiChartScale(values: [30, -10])
    #expect(scale.position(of: 30) == 0)
    #expect(scale.position(of: 0) == 0.75)
    #expect(scale.position(of: -10) == 1)
    #expect(scale.barRoom(height: 100, minimum: 4) == (75, 25))
    #expect(scale.barLength(of: -5, height: 100, minimum: 4) == 12.5)
    #expect(scale.barLength(of: -0.01, height: 100, minimum: 4) == 4)
  }

  @Test func keepsAllPositiveBarsOnTheBottom() {
    let scale = GenUiChartScale(values: [10, 20, 40])
    #expect(scale.position(of: 0) == 1)
    #expect(scale.barRoom(height: 100, minimum: 4) == (100, 0))
    #expect(scale.barLength(of: 10, height: 100, minimum: 4) == 25)
  }

  @Test func givesAllNegativeBarsTheHeight() {
    let scale = GenUiChartScale(values: [-10, -40])
    #expect(scale.position(of: 0) == 0)
    #expect(scale.barRoom(height: 100, minimum: 4) == (4, 100))
    #expect(scale.barLength(of: -10, height: 100, minimum: 4) == 25)
  }

  @Test func keepsTinyValuesFinite() {
    let tiny = Double.leastNonzeroMagnitude
    let scale = GenUiChartScale(values: [tiny])
    #expect(scale.position(of: tiny) == 0)
    #expect(scale.position(of: 0) == 1)
  }

  @Test func staysFiniteAtTheEndsOfARange() {
    let huge = Double.greatestFiniteMagnitude
    let scale = GenUiChartScale(values: [huge, -huge])
    #expect(scale.position(of: 0) == 0.5)
    #expect(scale.position(of: .nan) == 0.5)
  }
}
