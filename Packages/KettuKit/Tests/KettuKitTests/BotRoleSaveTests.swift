import Testing

@testable import KettuKit

@Suite struct BotRoleSaveTests {
  @Test func successAcknowledgesOnlyTheSubmittedText() {
    var draft = BotRoleDraft(role: "old", hash: "a")
    draft.text = "sent"
    let sent = draft.text
    draft.text = "sent and more"
    draft.rebase(role: sent, hash: "b")
    #expect(draft.edited)
    #expect(draft.text == "sent and more")
    #expect(draft.baseHash == "b")
    #expect(!draft.isBehind(sent))
    #expect(draft.isBehind("another change"))
    draft.rebase(role: draft.text, hash: "c")
    #expect(!draft.edited)
  }
}
