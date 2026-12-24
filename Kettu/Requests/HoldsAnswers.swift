import KettuKit
import SwiftUI

extension View {
  /// Holds the answers in this view back for a moment when it moved to another request by itself.
  /// `id` is the request shown, `chosen` the one the user last turned to, `answeredHere` tells
  /// whether a request that went was answered on this device, and `says` is read out once the
  /// answers work.
  func holdsAnswers(
    _ id: String?, chosen: String? = nil, answeredHere: @escaping (String) -> Bool, says: @escaping () -> String?
  ) -> some View {
    modifier(HoldsAnswers(id: id, chosen: chosen, answeredHere: answeredHere, says: says))
  }
}

/// Disabled, a button drops a tap instead of keeping it; scrolling and swiping go on.
private struct HoldsAnswers: ViewModifier {
  let id: String?
  let chosen: String?
  let answeredHere: (String) -> Bool
  let says: () -> String?
  @State private var pause = AnswerPause()

  func body(content: Content) -> some View {
    let held = pause.holds(id, chosen: chosen, answeredHere: answeredHere)
    content
      .disabled(held)
      .onChange(of: id, initial: true) { _, id in
        // With nothing shown it is settled below, since the next one may come right after.
        if id != nil, !held { pause.settle(id) }
      }
      .task(id: id) {
        guard pause.settled != id else { return }
        try? await Task.sleep(for: AnswerPause.length)
        guard !Task.isCancelled, pause.settled != id else { return }
        // Only this fades: the turn to the new request keeps the page's own animation.
        withAnimation(.easeOut(duration: 0.15)) { pause.settle(id) }
        if id != nil, let words = says() { AccessibilityNotification.Announcement(words).post() }
      }
  }
}

extension OpenRequest {
  /// What it asks for, to be read out.
  func spoken(folder: String?) -> String {
    if case .permission(let tool) = self {
      let subject = AskedSubject(tool, folder: folder)
      return subject.isMissing ? subject.missingWords : subject.line
    }
    return String(localized: "Request")
  }
}
