import KettuKit
import SwiftUI

/// The sessions and tasks a computer has outside any project, the latest first, as Home's rows
/// with what hangs under them; opened from Home's No project row.
struct NoProjectPage: View {
  let host: HostModel
  @Environment(AppModel.self) private var app
  @State private var runs = RunLines()
  @State private var views = TaskViews()

  var body: some View {
    let nodes = host.homeTree.filter(\.scratch).sorted { $0.updatedAt > $1.updatedAt }
    List {
      Group {
        if nodes.isEmpty {
          Text("No sessions outside a project on \(host.displayName).")
            .font(.subheadline)
            .foregroundStyle(.secondary)
            .padding(.horizontal, 20)
            .padding(.top, 22)
        }
        ForEach(nodes) { node in rows(node) }
      }
      .plainRow()
    }
    .environment(\.defaultMinListRowHeight, 0)
    .plainList()
    .contentMargins(.bottom, 24, for: .scrollContent)
    .navigationTitle("No project")
    .navigationBarTitleDisplayMode(.inline)
    .task(id: runs.key(followed(nodes))) { await runs.follow(followed(nodes)) }
    .task(id: views.key(opened(nodes))) { await views.refresh(opened(nodes)) }
  }

  @ViewBuilder private func rows(_ node: HomeNode) -> some View {
    let open = app.folds.isOpen(node)
    let group = HomeGroup(node)
    switch node.kind {
    case .session(let summary):
      SessionNodeRow(node: node, summary: summary, group: group, line: runs.line(host, summary), open: open) {
        app.folds.set(node, open: !open)
      }
      .equatable()
    case .task(let task):
      TaskNodeRow(node: node, task: task, group: group, open: open, view: views.view(host, task.id)) {
        app.folds.set(node, open: !open)
      }
    }
    if open, !node.children.isEmpty {
      TreeKidsRow(node: node, views: views, runs: runs)
    }
  }

  /// The running sessions a row shows: the parents' own, and the children of open ones.
  private func followed(_ nodes: [HomeNode]) -> [HomeSession] {
    nodes.flatMap { node -> [HomeSession] in
      var rows: [HomeSession] = []
      if let summary = node.session, summary.status.isRunning { rows.append((host, summary)) }
      guard app.folds.isOpen(node) else { return rows }
      for child in node.children {
        if case .session(let summary) = child.kind, summary.status.isRunning { rows.append((host, summary)) }
      }
      return rows
    }
  }

  /// The tasks whose steps hang open, whose rounds the rows show.
  private func opened(_ nodes: [HomeNode]) -> [HomeNode] {
    nodes.filter { $0.isTask && app.folds.isOpen($0) }
  }
}
