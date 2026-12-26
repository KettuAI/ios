import Testing

@testable import KettuKit

struct TaskNoteDraftTests {
  @Test func theSentNoteGoes() {
    #expect(TaskNoteDraft.kept("Use the new API", after: "Use the new API") == nil)
    // Spaces left around the words are no new words.
    #expect(TaskNoteDraft.kept("  Use the new API\n", after: "Use the new API") == nil)
  }

  @Test func wordsWrittenWhileSendingStay() {
    let longer = "Use the new API, and test it"
    #expect(TaskNoteDraft.kept(longer, after: "Use the new API") == longer)
    #expect(TaskNoteDraft.kept("Something else", after: "Use the new API") == "Something else")
    #expect(TaskNoteDraft.kept(nil, after: "Use the new API") == nil)
  }
}
