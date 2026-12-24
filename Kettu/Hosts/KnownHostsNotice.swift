import KettuKit
import SwiftUI

/// Says that some or all of the paired computers could not be read, over the lists they are
/// missing from. Records can be removed once asked; a whole file can be read again.
struct KnownHostsNotice: View {
  let issue: KnownHostStore.Issue
  @Environment(AppModel.self) private var app
  @State private var asking = false
  /// Why the last removal or read did not work.
  @State private var failure: Text?

  var body: some View {
    NoticeFrame {
      Image(icon: .alert).font(Typography.icon(18)).foregroundStyle(Palette.att).accessibilityHidden(true)
    } content: {
      title.font(Typography.scaled(15, .semibold, relativeTo: .subheadline)).foregroundStyle(Palette.ink)
      detail.font(Typography.scaled(13.5, relativeTo: .footnote)).foregroundStyle(Palette.ink3).padding(.top, 2)
      if let failure {
        failure.font(Typography.scaled(13.5, relativeTo: .footnote)).foregroundStyle(Palette.ink).padding(.top, 6)
      }
      button.buttonStyle(.secondary(.small)).padding(.top, 10)
    }
    .fixedSize(horizontal: false, vertical: true)
    .multilineTextAlignment(.leading)
    // What went wrong was about the issue shown then.
    .onChange(of: issue) { failure = nil }
    .alert(Text("Remove what can't be read?"), isPresented: $asking) {
      Button("Cancel", role: .cancel) {}
      Button("Remove", role: .destructive, action: remove)
    } message: {
      Text(
        "Use this for a computer you no longer use. Only the unreadable records are removed, and this can't be undone."
      )
    }
  }

  private var title: Text {
    switch issue {
    case .records(let count): Text("Pair ^[\(count) computer](inflect: true) again")
    case .file: Text("Couldn't read your paired computers")
    }
  }

  private var detail: Text {
    let model = UIDevice.current.model
    return switch issue {
    case .records:
      Text("What couldn't be read stays on this \(model) until you pair again.")
    case .file(copyKept: true):
      Text("The file is unchanged and a copy was kept. New pairings can't be saved until it can be read.")
    case .file(copyKept: false):
      Text("The file is unchanged. New pairings can't be saved until it can be read.")
    }
  }

  @ViewBuilder private var button: some View {
    switch issue {
    case .records:
      Button("Remove…") { asking = true }
    case .file:
      Button("Retry") {
        app.readKnownHosts()
        if case .file = app.knownHostsIssue { failure = Text("It still can't be read.") }
      }
    }
  }

  private func remove() {
    do {
      try app.removeUnreadableHosts()
      failure = nil
    } catch {
      failure = Text("Couldn't remove it: \(error.localizedDescription)")
    }
  }
}
