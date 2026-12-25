import Testing

@testable import KettuKit

struct UsageUnknownCostTests {
  private func parts(tokens: Int, cost: Double?, unpriced: Int) -> TokenParts {
    var parts = TokenParts()
    parts.input = tokens
    parts.cost = cost
    parts.unpricedTokens = unpriced
    return parts
  }

  @Test func saysHowMuchHasNoPrice() {
    #expect(parts(tokens: 0, cost: nil, unpriced: 0).unknownCost == nil)
    #expect(parts(tokens: 10, cost: nil, unpriced: 10).unknownCost == .all)
    #expect(parts(tokens: 10, cost: 1, unpriced: 4).unknownCost == .part)
    #expect(parts(tokens: 10, cost: 1, unpriced: 0).unknownCost == nil)
  }
}
