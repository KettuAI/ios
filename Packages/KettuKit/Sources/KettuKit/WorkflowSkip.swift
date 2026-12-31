// Which steps the user can leave out of a workflow, as the host decides it (`canSkipStep` in
// `src/shared/workflow.ts`). The host refuses what this rule does not allow, so both sides keep the
// same rule and the same cases (`workflow-skip.test.ts`).

extension Workflow {
  /// The one way on from a step that is left out: the outcome to follow when no agent is there to
  /// choose one. An arrow back and an outcome that gives the task up are no way on, and outcomes that
  /// lead to different places leave nothing to follow, so the step cannot be left out.
  public func wayForward(from stepId: String) -> WorkflowOutcome? {
    guard let step = steps.first(where: { $0.id == stepId }) else { return nil }
    let forward = step.outcomes.filter { $0.end != .dropped && !pointsBack(from: stepId, $0) }
    let places = Set(forward.map { outcome in outcome.end.map { ["end", $0.rawValue] } ?? ["to"] + outcome.to })
    return places.count == 1 ? forward[0] : nil
  }

  /// Whether a step can be left out together with the ones left out already. One step always stays,
  /// and a step that both brings branches together and splits again has to run, to merge them.
  public func canSkip(_ stepId: String, with skipped: some Sequence<String> = []) -> Bool {
    guard wayForward(from: stepId) != nil else { return false }
    let out = Set(skipped).union([stepId])
    guard !steps.allSatisfy({ out.contains($0.id) }) else { return false }
    return !out.contains { id in
      (wayForward(from: id)?.to.count ?? 0) > 1 && bringsTogether(id, skipped: out)
    }
  }

  /// Whether several branches can still be apart when they reach the step: it brings them together
  /// itself, or no agent merges them at a step before it.
  private func bringsTogether(_ stepId: String, skipped: Set<String>) -> Bool {
    let from = steps.filter { step in
      step.outcomes.contains { $0.to.contains(stepId) && !pointsBack(from: step.id, $0) }
    }
    if from.count > 1 { return true }
    return from.contains { step in
      (skipped.contains(step.id) || step.by == .you) && bringsTogether(step.id, skipped: skipped)
    }
  }

  /// As the host tells an arrow back: one to a step the workflow does not have counts as one too.
  private func pointsBack(from stepId: String, _ outcome: WorkflowOutcome) -> Bool {
    let at = stepIndex(stepId) ?? -1
    return outcome.to.contains { (stepIndex($0) ?? -1) <= at }
  }
}
