import KettuKit
import SwiftUI

/// What a workflow stop confirmation dialog names: the workflow's title and its active step (if any).
struct WorkflowStopPrompt: Equatable {
  var title: String
  var stepName: String?

  init(title: String, stepName: String? = nil) {
    self.title = title
    let trimmed = stepName?.trimmingCharacters(in: .whitespacesAndNewlines)
    self.stepName = trimmed?.isEmpty == false ? trimmed : nil
  }

  /// Resolves the title and current active step name from a full `TaskView`.
  @MainActor
  init(view: TaskView, preferredStepId: String? = nil) {
    let stepId =
      preferredStepId
      ?? view.steps.first(where: {
        $0.state == .running || $0.heldByUser != nil || $0.state == .needsYou || $0.state == .error
      })?.id
      ?? view.steps.first(where: { $0.state == .waiting })?.id
      ?? view.rounds.last(where: { $0.state != .done && $0.state != .stopped })?.stepId
    self.init(title: view.summary.title, stepName: stepId.map { TaskWords.step(view, $0) })
  }

  /// Resolves the title and current active step name from a `TaskSummary` (and optional `Workflow`
  /// for localized step names).
  @MainActor
  init(summary: TaskSummary, workflow: Workflow? = nil, preferredStepId: String? = nil) {
    let step =
      preferredStepId.flatMap { id in summary.steps.first(where: { $0.id == id }) }
      ?? summary.steps.first(where: {
        $0.state == .running || $0.heldByUser != nil || $0.state == .needsYou || $0.state == .error
      })
      ?? summary.steps.first(where: { $0.state == .waiting })
    let name: String? =
      if let step {
        workflow?.stepName(step.id, locale: TaskWords.locale) ?? step.shownName
      } else {
        preferredStepId.map { workflow?.stepName($0, locale: TaskWords.locale) ?? $0 }
      }
    self.init(title: summary.title, stepName: name)
  }

  var alertTitle: String {
    let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.isEmpty {
      return String(localized: "Stop workflow?")
    }
    return String(localized: "Stop workflow \u{201C}\(trimmed)\u{201D}?")
  }

  var alertMessage: String {
    if let stepName {
      return String(
        localized:
          "\u{201C}\(stepName)\u{201D} stops, and the steps after it are not done. The changed files and every step's session stay."
      )
    }
    return String(
      localized:
        "The running step stops, and the steps after it are not done. The changed files and every step's session stay."
    )
  }
}

extension View {
  /// Confirmation alert for stopping a running workflow, using the primary (non-destructive)
  /// action styling and unified copy across every screen.
  func stopWorkflowAlert(
    isPresented: Binding<Bool>,
    prompt: WorkflowStopPrompt?,
    confirm: @escaping () -> Void
  ) -> some View {
    alert(
      prompt?.alertTitle ?? String(localized: "Stop workflow?"),
      isPresented: isPresented
    ) {
      Button("Keep running", role: .cancel) {}
      Button("Stop workflow", action: confirm)
    } message: {
      Text(
        prompt?.alertMessage
          ?? String(
            localized:
              "The running step stops, and the steps after it are not done. The changed files and every step's session stay."
          )
      )
    }
  }
}
