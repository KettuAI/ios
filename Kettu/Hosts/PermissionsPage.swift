import KettuKit
import SwiftUI

/// What agents may do on a computer without asking: use its apps, the devices on it, and what
/// artifacts' pages were allowed.
struct PermissionsPage: View {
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
