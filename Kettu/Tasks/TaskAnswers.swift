import KettuKit
import SwiftUI

/// What became of an answer to a step that waits.
enum StepSend {
  case sent(TaskView)
  /// One for the same step is on its way already.
  case ignored
  /// The step no longer waits: it was answered elsewhere, or the task moved on or ended.
  case handled(TaskView)
  case failed(String?)
}

extension HostModel {
  /// A step that waits, as every page that answers it names it in `taskDrafts` and `taskSends`.
  func stepKey(_ taskId: String, _ need: TaskNeed) -> String { "\(taskId)/\(TaskDockWords.key(need))" }

  /// The note written for a step that waits, kept until it is sent or put away.
  func stepDraft(_ key: String) -> Binding<String> {
    Binding(get: { self.taskDrafts[key] ?? "" }, set: { self.taskDrafts[key] = $0.isEmpty ? nil : $0 })
  }

  /// The note being written for a task, kept until the computer takes it or it is put away.
  func taskNote(_ taskId: String) -> Binding<String> {
    Binding(get: { self.taskNotes[taskId] ?? "" }, set: { self.taskNotes[taskId] = $0.isEmpty ? nil : $0 })
  }

  /// Sends one answer for a step that waits. A second one while it is on its way is dropped, the
  /// note stays until the answer went, and a refusal reads the task again to tell a step already
  /// handled from a request that failed.
  func send(_ taskId: String, _ key: String, _ request: (HostClient) async throws -> TaskView) async -> StepSend {
    guard taskSends.insert(key).inserted else { return .ignored }
    defer { taskSends.remove(key) }
    do {
      let view = try await request(client)
      taskDrafts[key] = nil
      return .sent(view)
    } catch {
      let now = try? await client.task(taskId)
      if let now, !TaskDock.needs(now).contains(where: { stepKey(taskId, $0) == key }) { return .handled(now) }
      return .failed(words(for: error))
    }
  }

  static var stepHandled: String {
    String(localized: "This step was already handled. The task has moved on.")
  }
}

/// Notes that have no field left: those for steps that no longer wait, and the task's own once it
/// ended, so what happens elsewhere does not throw away what was typed here.
struct TaskLeftNotes: View {
  let view: TaskView
  let host: HostModel

  private var keys: [String] {
    let waiting = Set(TaskDock.needs(view).map { host.stepKey(view.id, $0) })
    return host.taskDrafts.keys.filter {
      $0.hasPrefix("\(view.id)/") && !waiting.contains($0) && !host.taskSends.contains($0)
    }.sorted()
  }

  /// The task's note that was never added, once no field takes it any more.
  private var taskNote: String? {
    guard view.status != .running, !host.taskNoteSends.contains(view.id) else { return nil }
    return host.taskNotes[view.id]?.noteValue
  }

  var body: some View {
    if let taskNote {
      // Copied by a button, since a long note is cut here and a selection takes a word at a time.
      left(Text("The task ended. Your note is still here:"), taskNote, copies: true) { host.taskNotes[view.id] = nil }
    }
    ForEach(keys, id: \.self) { key in
      left(Text("This step no longer waits. Your note is still here:"), host.taskDrafts[key] ?? "") {
        host.taskDrafts[key] = nil
      }
    }
  }

  private func left(_ title: Text, _ note: String, copies: Bool = false, discard: @escaping () -> Void) -> some View {
    Banner(tone: .bad, icon: .alert) {
      VStack(alignment: .leading, spacing: 6) {
        title
        Text(verbatim: note).textSelection(.enabled).lineLimit(6)
        HStack(spacing: 18) {
          if copies { Button("Copy") { UIPasteboard.general.string = note }.fontWeight(.medium) }
          Button("Discard note", action: discard).fontWeight(.medium)
        }
      }
      .fixedSize(horizontal: false, vertical: true)
    }
    .padding(.horizontal, 16)
    .padding(.bottom, 8)
  }
}

/// The files and links a round handed in, beside its document and note.
struct TaskHandedFiles: View {
  let round: RoundView
  let host: HostModel

  var body: some View {
    let files = round.handedFiles
    if !files.isEmpty {
      TaskDeliverableRows(deliverables: files, host: host) { _, _ in }
        .padding(.horizontal, 11)
        .background(Palette.subtle, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
  }
}
