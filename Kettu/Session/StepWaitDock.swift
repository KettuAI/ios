import KettuKit
import SwiftUI

/// Over a step session's composer, what its task waits for the person to do, answered where the
/// session was opened: a notification about a task opens a step's session. Folded, it leaves the
/// composer with a pill that brings it back.
struct StepWaitDock<Composer: View>: View {
  let session: SessionModel
  let step: StepSessionModel?
  @ViewBuilder let composer: Composer
  @Environment(AppModel.self) private var app
  /// Nil until the person folds or opens it: a reply being written in place of a request starts
  /// folded, so the composer it was asked for is there.
  @State private var folded: Bool?
  @State private var shown: String?

  var body: some View {
    if let step, let view = step.view.map(withoutOwnAsk), let model = step.task {
      let needs = TaskDock.needs(view)
      VStack(spacing: 8) {
        TaskLeftNotes(view: view, host: session.host)
        if needs.isEmpty {
          composer
        } else if folded ?? session.replyingInstead {
          TaskWaitPill(title: TaskDockWords.title(needs[0], view: view, host: session.host)) {
            withAnimation(.snappy(duration: 0.3)) { folded = false }
          }
          composer
        } else {
          TaskDock(view: view, model: model, actions: actions, shown: selection(needs)) {
            withAnimation(.snappy(duration: 0.3)) { folded = true }
          }
          .padding(.bottom, 4)
        }
      }
      .alert(
        "Something went wrong",
        isPresented: Binding(get: { model.actionError != nil }, set: { _ in model.actionError = nil })
      ) {
        Button("OK", role: .cancel) {}
      } message: {
        Text(model.actionError ?? "")
      }
    } else {
      composer
    }
  }

  /// Without what this session itself asks: it is answered here, on its card or from the composer.
  private func withoutOwnAsk(_ view: TaskView) -> TaskView {
    var view = view
    view.needs.removeAll { if case .asking(_, _, session.id) = $0 { true } else { false } }
    return view
  }

  /// What the person turned to, else what this session's own step waits for.
  private func selection(_ needs: [TaskNeed]) -> Binding<String?> {
    let own = needs.first { $0.stepId == step?.ref?.stepId }.map(TaskDockWords.key)
    return Binding(get: { shown ?? own }, set: { shown = $0 })
  }

  private var actions: TaskActions {
    let task = TaskRef(hostId: session.host.id, taskId: step?.ref?.taskId ?? "")
    return TaskActions(
      openSession: { id in
        if id == session.id {
          folded = true
        } else {
          app.open(SessionRef(hostId: session.host.id, sessionId: id), regular: app.usesSplitSelection)
        }
      },
      openDocument: { app.openDocument(of: task, roundId: $0) },
      openReview: { app.openDocument(of: task, roundId: $0) },
      pick: { _ in app.open(task) },
      removeWorktree: { _ in })
  }
}
