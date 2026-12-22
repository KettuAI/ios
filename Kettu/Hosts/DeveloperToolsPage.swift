import KettuKit
import SwiftUI

/// The programs agents work with on a computer: Git and GitHub, where worktrees go and the shell.
struct DeveloperToolsPage: View {
  let host: HostModel
  @State private var tools: GitTools?
  @State private var toolsError: String?

  private var admin: HostAdminModel { host.admin }

  var body: some View {
    Form {
      if let settings = admin.settings {
        Section {
          gitRow
          ghRow
          HostSettingSwitch(
            host: host, title: String(localized: "Fetch in the background"),
            detail: String(localized: "Every 5 minutes, so ahead and behind stay current."),
            value: settings.git.backgroundFetch
          ) { HostSettingsPatch().backgroundFetch($0) }
          NavigationLink {
            HostPathPage.worktreeLocation(host: host, root: settings.git.worktreeRoot)
          } label: {
            LabeledContent {
              Text(verbatim: settings.git.worktreeRoot ?? String(localized: "Next to each project")).lineLimit(1)
                .truncationMode(.head)
            } label: {
              Text("Worktree location")
            }
          }
        } header: {
          Text("Git")
        } footer: {
          FormFootnoteMark {
            Text("Pull requests and their checks come through gh. Sign in to gh on \(host.displayName).")
          }
        }
        Section {
          NavigationLink {
            HostPathPage.shell(host: host, path: settings.terminal.shellPath)
          } label: {
            LabeledContent {
              Text(verbatim: shellName(settings.terminal.shellPath)).lineLimit(1)
            } label: {
              Text("Shell")
            }
          }
        } header: {
          Text("Terminal")
        }
      } else {
        Section { LoadingRow(host: host) }
      }
    }
    .formPage(Text("Developer tools"), computer: host)
    .task {
      do { tools = try await host.client.gitTools() } catch { toolsError = error.localizedDescription }
    }
  }

  /// The shell's program name, or Default for the system's own.
  private func shellName(_ path: String?) -> String {
    guard let path else { return String(localized: "Default") }
    return path.split(whereSeparator: { $0 == "/" || $0 == "\\" }).last.map(String.init) ?? path
  }

  private var gitRow: some View {
    LabeledContent {
      if let tools {
        Text(tools.git.found ? "Found" : "Not found on PATH")
          .foregroundStyle(tools.git.found ? Palette.ok : Palette.danger)
      } else {
        toolsState
      }
    } label: {
      Label {
        VStack(alignment: .leading, spacing: 1) {
          Text("Git")
          Text(verbatim: tools?.git.version ?? String(localized: "Branch, changes and commits in the top bar."))
            .font(Typography.facts).foregroundStyle(Palette.ink3)
        }
      } icon: {
        Image(icon: .branch)
      }
    }
  }

  private var ghRow: some View {
    LabeledContent {
      if let gh = tools?.gh {
        switch gh.state {
        case .ready: Text("Ready").foregroundStyle(Palette.ok)
        case .signedOut: Text("Not signed in").foregroundStyle(.secondary)
        case .notInstalled: EmptyView()
        }
      } else {
        toolsState
      }
    } label: {
      Label {
        VStack(alignment: .leading, spacing: 1) {
          Text("GitHub CLI")
          Text(verbatim: ghLine).font(Typography.facts).foregroundStyle(Palette.ink3)
        }
      } icon: {
        Image(icon: .code)
      }
    }
  }

  @ViewBuilder private var toolsState: some View {
    if toolsError != nil {
      Image(icon: .alertCircle).foregroundStyle(Palette.dangerStrong)
    } else {
      DotMatrix(phase: .think, size: 14, tint: Palette.ink3)
    }
  }

  /// "2.83.0 · Signed in as octocat", or what gh is for while it is not read or not installed.
  private var ghLine: String {
    guard let gh = tools?.gh else {
      return toolsError ?? String(localized: "Pull requests and their checks, through gh.")
    }
    if gh.state == .notInstalled { return String(localized: "Not installed") }
    let account = gh.account.map { String(localized: "Signed in as \($0)") }
    return [gh.version, gh.state == .ready ? account : nil].compactMap { $0 }.joined(separator: " · ")
  }
}
