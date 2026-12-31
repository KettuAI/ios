import Foundation
import Testing

@testable import KettuKit

// Which steps the user can leave out of a workflow. The host and every app share this rule, so the
// cases are the host's own (`src/shared/workflow-skip.test.ts`), taken over as they are.

/// Steps in order, each with where its outcomes lead: steps, `end:done` or `end:dropped`.
private struct Flow: Sendable {
  typealias Step = (id: String, to: [[String]])
  /// What is left out already, the step asked about, and whether it can be left out too.
  typealias Ask = (skipped: [String], step: String, can: Bool)

  let why: String
  let steps: [Step]
  /// The steps the user does themselves.
  var yours: Set<String> = []
  let asks: [Ask]

  var workflow: Workflow {
    get throws {
      let steps: [JSONValue] = steps.map { step in
        let outcomes: [JSONValue] = step.to.enumerated().map { at, ids in
          let end: String? =
            switch ids.first {
            case "end:done": "done"
            case "end:dropped": "dropped"
            default: nil
            }
          return [
            "name": .string("Outcome \(at + 1)"), "to": .array(end == nil ? ids.map(JSONValue.string) : []),
            "end": end.map(JSONValue.string) ?? .null, "limit": .null,
          ]
        }
        return [
          "id": .string(step.id), "name": .string(step.id), "prompt": .string(step.id),
          "by": yours.contains(step.id) ? "you" : "agent", "handIn": "note", "outcomes": .array(outcomes),
          "youReview": false, "hint": .null, "reviewOf": [], "tools": ["mcp": [], "skills": []],
        ]
      }
      return try JSONValue.object([
        "format": 1, "name": "Flow", "description": "", "locales": [:], "sendBackLimit": 3, "steps": .array(steps),
      ]).decode()
    }
  }
}

private let flows: [Flow] = [
  Flow(
    why: "steps in a row, until one is left",
    steps: [("plan", [["build"]]), ("build", [["ship"]]), ("ship", [["end:done"]])],
    asks: [
      ([], "plan", true),
      ([], "build", true),
      ([], "ship", true),
      (["plan"], "build", true),
      (["plan", "build"], "ship", false),
      (["ship", "plan"], "build", false),
      (["build"], "build", true),
      ([], "nowhere", false),
    ]),
  Flow(
    why: "an arrow back and one that gives the task up are no way forward",
    steps: [
      ("build", [["check"]]),
      ("check", [["ship"], ["build"], ["check"], ["end:dropped"]]),
      ("ship", [["end:done"], ["build"]]),
      ("never", [["build"], ["end:dropped"]]),
    ],
    asks: [
      ([], "check", true),
      ([], "ship", true),
      ([], "never", false),
    ]),
  Flow(
    why: "outcomes that lead to different places leave the choice to the user",
    steps: [
      ("triage", [["fix"], ["ask"]]),
      ("fix", [["ship"], ["ship"]]),
      ("ask", [["ship"], ["end:done"]]),
      ("plan", [["ship"], ["ship", "tell"]]),
      ("ship", [["end:done"], ["end:done"]]),
      ("tell", [["end:done"]]),
    ],
    asks: [
      ([], "triage", false),
      ([], "fix", true),
      ([], "ask", false),
      ([], "plan", false),
      ([], "ship", true),
    ]),
  Flow(
    why: "a step that splits, the branches, and the one that brings them together",
    steps: [
      ("split", [["front", "back"]]),
      ("front", [["join"]]),
      ("back", [["join"]]),
      ("join", [["ship"], ["split"]]),
      ("ship", [["end:done"]]),
    ],
    asks: [
      ([], "split", true),
      (["split"], "front", true),
      (["split", "front"], "back", true),
      (["split", "front", "back"], "join", true),
      (["split", "front", "back", "join"], "ship", false),
    ]),
  Flow(
    why: "a step that brings branches together and splits again has to merge them",
    steps: [
      ("split", [["a", "b"]]),
      ("a", [["join"]]),
      ("b", [["join"]]),
      ("join", [["c", "d"]]),
      ("c", [["end:done"]]),
      ("d", [["end:done"]]),
    ],
    asks: [
      ([], "join", false),
      (["a", "b"], "join", false),
      ([], "a", true),
    ]),
  Flow(
    why: "so has one of two steps in a row that do so together, whichever is asked about last",
    steps: [
      ("split", [["a", "b"]]),
      ("a", [["join"]]),
      ("b", [["join"]]),
      ("join", [["tidy"]]),
      ("tidy", [["again"]]),
      ("again", [["c", "d"], ["join"]]),
      ("c", [["end:done"]]),
      ("d", [["end:done"]]),
    ],
    asks: [
      ([], "join", true),
      ([], "again", true),
      (["join"], "again", true),
      (["again"], "join", true),
      (["join", "tidy"], "again", false),
      (["join", "again"], "tidy", false),
      (["tidy", "again"], "join", false),
    ]),
  Flow(
    why: "the user merges nothing, so a step of theirs in between does not help",
    steps: [
      ("split", [["a", "b"]]),
      ("a", [["join"]]),
      ("b", [["join"]]),
      ("join", [["again"]]),
      ("again", [["c", "d"]]),
      ("c", [["end:done"]]),
      ("d", [["end:done"]]),
    ],
    yours: ["join"],
    asks: [
      ([], "again", false),
      ([], "join", true),
    ]),
]

@Suite struct WorkflowSkipRule {
  @Test(arguments: flows.indices) func agreesWithTheHost(_ index: Int) throws {
    let flow = flows[index]
    let workflow = try flow.workflow
    for ask in flow.asks {
      #expect(
        workflow.canSkip(ask.step, with: ask.skipped) == ask.can,
        "\(flow.why): with \(ask.skipped) skipped, \(ask.step)")
    }
  }

  @Test func followsTheOneWayOn() throws {
    let row = try flows[0].workflow
    #expect(row.wayForward(from: "plan")?.to == ["build"])
    #expect(row.wayForward(from: "ship")?.end == .done)
    #expect(try flows[2].workflow.wayForward(from: "triage") == nil)
  }
}
