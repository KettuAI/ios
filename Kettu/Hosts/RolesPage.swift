import KettuKit
import SwiftUI

/// The roles a new session on a computer can start as, from its plugins and its own folder.
struct RolesPage: View {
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
