import Testing

@testable import KettuKit

@Suite struct ThreadOutlineScrollTests {
  private func reading(offset: Double, content: Double = 4000, container: Double = 800) -> ThreadOutlineScroll {
    .quantized(
      contentOffsetY: offset, contentHeight: content, containerHeight: container, topInset: 100, bottomInset: 90)
  }

  @Test func onlyTheThreadMovingUpLetsGoOfItsEnd() {
    let atEnd = reading(offset: 3290)
    #expect(atEnd.toEnd == 0)
    // A tap on the status bar.
    #expect(reading(offset: 3270).movedUp(since: atEnd))
    #expect(reading(offset: 2000).movedUp(since: atEnd))
    // A reply that grows, or a composer that does, takes the end away and is followed.
    #expect(!reading(offset: 3290, content: 4060).movedUp(since: atEnd))
    #expect(!reading(offset: 3290, container: 740).movedUp(since: atEnd))
    #expect(!atEnd.movedUp(since: reading(offset: 3270)))
    // The keyboard went away, or a row folded: the thread is past its end and comes back to it, or
    // stops short of it when a request comes in at the bottom.
    let past = reading(offset: 3590)
    #expect(past.toEnd < 0)
    #expect(!atEnd.movedUp(since: past))
    #expect(!reading(offset: 3250).movedUp(since: past))
  }
}
