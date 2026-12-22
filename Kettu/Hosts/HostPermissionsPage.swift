import KettuKit
import SwiftUI

/// What agents may do on a computer without asking: use its apps, the devices on it, and what
/// artifacts' pages were allowed.
struct HostPermissionsPage: View {
  let host: HostModel

  private var admin: HostAdminModel { host.admin }

  var body: some View {
    Form {
      Section {
        NavigationLink {
          ComputerUsePage(host: host)
        } label: {
          LabeledContent {
            if let value = computerUse { Text(verbatim: value) }
          } label: {
            Label("Computer use", image: .cursor)
          }
        }
        NavigationLink {
          AllowedDevicesPage(host: host)
        } label: {
          Label("Mobile devices", image: .phone)
        }
        NavigationLink {
          PagePermissionsPage(host: host)
        } label: {
          Label("Artifacts", image: .artifacts)
        }
      }
    }
    .formPage(Text("Permissions"), computer: host)
  }

  private var computerUse: String? {
    switch admin.computerUseSupport {
    case .loading: nil
    case .unsupported: String(localized: "Not on \(host.displayName)")
    case .older: String(localized: "Update needed")
    case .supported:
      admin.settings.map { $0.effectiveComputerUse.enabled ? String(localized: "On") : String(localized: "Off") }
    }
  }
}

/// The roles a new session on a computer can start as, from its plugins and its own folder.
struct HostRolesPage: View {
  let host: HostModel

  private var plugins: HostPlugins { .of(host) }

  var body: some View {
    Form {
      Section {
        ForEach(plugins.roles) { role in
          VStack(alignment: .leading, spacing: 1) {
            Text(verbatim: role.title)
            if !role.description.isEmpty {
              Text(verbatim: role.description).font(Typography.facts).foregroundStyle(Palette.ink3)
            }
          }
        }
        if plugins.loaded, plugins.roles.isEmpty {
          Text("No roles yet. They come with plugins from the Marketplace.").foregroundStyle(Palette.ink3)
        } else if !plugins.loaded, plugins.supported {
          LoadingRow(host: host)
        }
      } footer: {
        FormFootnoteMark { Text("Choose one when you start a session.") }
      }
    }
    .formPage(Text("Roles"), computer: host)
    .task { await plugins.follow() }
  }
}
