import Testing

@testable import KettuKit

@Suite struct ModelRatingTests {
  private func rating(_ value: String, _ name: String) -> ModelRating? {
    ModelRating.of(row: ConfigOption.Choice(value: value, name: name))
  }

  @Test func antigravityTiersHaveTheirOwnRatings() {
    let argon = ModelRating(speed: 2, quality: 5, cost: 4)
    #expect(rating("gemini-4-carbon", "Gemini 4 Carbon") == argon)
    #expect(rating("gemini-4-argon", "Gemini 4 Argon") == argon)
    #expect(rating("gemini-4-neon", "Gemini 4 Neon") == ModelRating(speed: 3, quality: 4, cost: 3))
    #expect(rating("gemini-4-hydrogen", "Gemini 4 Hydrogen") == ModelRating(speed: 5, quality: 3, cost: 1))
  }

  @Test func otherModelsKeepTheirRows() {
    #expect(rating("gemini-4-flash", "Gemini 4 Flash") == ModelRating(speed: 5, quality: 3, cost: 1))
    #expect(rating("gemini-3-pro", "Gemini 3 Pro") == ModelRating(speed: 3, quality: 5, cost: 3))
    #expect(rating("claude-sonnet-5-6", "Claude Sonnet 5.6") == ModelRating(speed: 4, quality: 4, cost: 3))
    #expect(rating("gpt-oss-120b", "GPT-OSS 120B") == ModelRating(speed: 4, quality: 3, cost: 1))
    #expect(rating("neonatal-1", "Neonatal 1") == nil)
  }
}
