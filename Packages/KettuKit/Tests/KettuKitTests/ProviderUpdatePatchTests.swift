import Foundation
import Testing

@testable import KettuKit

@Suite struct ProviderUpdatePatchTests {
  @Test func encodesAddedModelIdsOnlyWhenNonEmpty() throws {
    let model = ProviderModel(id: "new-model", contextWindow: 128_000, enabled: true, source: .custom)

    let withIds = ProviderUpdatePatch(models: [model], addedModelIds: ["new-model"]).json.objectValue
    let encodedIds = try #require(withIds?["addedModelIds"])
    #expect(encodedIds == .array([.string("new-model")]))

    let withEmpty = ProviderUpdatePatch(models: [model], addedModelIds: []).json.objectValue
    #expect(withEmpty?["addedModelIds"] == nil)

    let withNil = ProviderUpdatePatch(models: [model]).json.objectValue
    #expect(withNil?["addedModelIds"] == nil)
  }
}
