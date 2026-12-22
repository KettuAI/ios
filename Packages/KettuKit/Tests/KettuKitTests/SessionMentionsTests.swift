import Testing

@testable import KettuKit

struct SessionMentionsTests {
  private let grid = SessionMention(
    sessionId: "s-1a2b", title: "Weekly [grid] view", projectPath: "/Users/me/habit-tracker", status: "idle")

  @Test func writesTheBlockEveryClientReads() {
    let sent = SessionMentions.write("Do it the way @session:s-1a2b did, not @session:gone") { id in
      id == "s-1a2b" ? grid : nil
    }
    #expect(
      sent == """
        Do it the way "Weekly [grid] view" did, not

        Referenced sessions (the user picked these; read them with get_session / read_session_history and message them with send_message, using the exact id):
        - [Weekly \\[grid\\] view](kettu://session/s-1a2b) (`sessionId`: `s-1a2b`, `project`: `/Users/me/habit-tracker`, `status`: `idle`)
        """)
    let read = SessionMentions.read(sent)
    #expect(read?.text == "Do it the way \"Weekly [grid] view\" did, not")
    #expect(read?.sessions == [grid])
    #expect(SessionMentions.draft(from: sent) == "Do it the way @session:s-1a2b did, not")
  }

  @Test func readsOneOnAnotherComputer() {
    let read = SessionMentions.read(
      """
      Referenced sessions (the user picked these; read them with `get_session` / `read_session_history` and message them with `send_message`, using the exact id):
      - [Notes](kettu://session/n1) (`sessionId`: `n1`, `project`: `none`, `host`: `h2`, `hostName`: `build-box`, `status`: `running`)
      """)
    #expect(read?.text == "")
    #expect(read?.sessions == [SessionMention(sessionId: "n1", title: "Notes", hostId: "h2", status: "running")])
  }

  @Test func leavesOtherTextAlone() {
    #expect(SessionMentions.read("See [this](kettu://session/n1)") == nil)
    #expect(
      SessionMentions.read(
        "Referenced sessions (the user picked these; read them with get_session / read_session_history and message them with send_message, using the exact id):\n- [A](kettu://session/a) (`sessionId`: `b`, `project`: `none`)"
      ) == nil)
    #expect(SessionMentions.write("mail me@session.dev") { _ in nil } == "mail me@session.dev")
  }
}
