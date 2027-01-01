import Testing

@testable import KettuKit

struct BotIdentityEditTests {
  private let opened = BotView(id: "b", name: "Scout", handle: "scout", description: "Reads the logs")

  /// The same Bot after someone changed it on the computer.
  private var renamed: BotView {
    var bot = opened
    bot.name = "Ranger"
    bot.handle = "ranger"
    return bot
  }

  @Test func untouchedFieldsFollowTheComputerAndAreNotSent() {
    var edit = BotIdentityEdit()
    #expect(edit.changes(for: renamed) == nil)
    edit.setSummary("Watches the builds ", on: opened)
    #expect(edit.name(of: renamed) == "Ranger")
    #expect(edit.handle(of: renamed) == "ranger")
    #expect(edit.changes(for: renamed) == BotChanges(description: "Watches the builds"))
  }

  @Test func aTypedFieldKeepsWhatWasTypedOverAChangeOnTheComputer() {
    var edit = BotIdentityEdit()
    edit.setName("Lookout", on: opened)
    #expect(edit.name(of: renamed) == "Lookout")
    #expect(edit.changes(for: renamed) == BotChanges(name: "Lookout"))
  }

  @Test func changingAFieldBackSendsNothing() {
    var edit = BotIdentityEdit()
    edit.setName("Scou", on: opened)
    edit.setName("Scout", on: renamed)
    edit.setHandle("scout2", on: opened)
    edit.setHandle("scout", on: opened)
    edit.setSummary("Reads the logs ", on: opened)
    #expect(edit.changes(for: renamed) == nil)
  }

  @Test func aNameWithOnlySpacesAddedFollowsTheComputer() {
    var edit = BotIdentityEdit()
    edit.setName(opened.name + " ", on: opened)
    #expect(edit.name(of: opened) == opened.name + " ")
    var bot = opened
    bot.name = "Ranger"
    #expect(edit.name(of: bot) == "Ranger")
    #expect(edit.changes(for: bot) == nil)
  }

  @Test func anEmptyNameCannotBeSaved() {
    var edit = BotIdentityEdit()
    edit.setHandle("lookout", on: opened)
    edit.setName("  ", on: opened)
    #expect(edit.changes(for: opened) == nil)
  }

  @Test func whatWasSavedFollowsTheComputerAgain() {
    var edit = BotIdentityEdit()
    edit.setName("Lookout ", on: opened)
    edit.saved(edit)
    #expect(edit == BotIdentityEdit())
  }

  @Test func whatWasTypedDuringASaveStays() {
    var edit = BotIdentityEdit()
    edit.setName("Lookout", on: opened)
    edit.setHandle("lookout", on: opened)
    let sent = edit
    edit.setName("Scout", on: opened)
    edit.setSummary("Watches", on: opened)
    edit.saved(sent)
    var bot = opened
    bot.name = "Lookout"
    bot.handle = "lookout"
    #expect(edit.name(of: bot) == "Scout")
    #expect(edit.handle(of: bot) == "lookout")
    #expect(edit.changes(for: bot) == BotChanges(name: "Scout", description: "Watches"))
  }
}
