import Testing

@testable import KettuKit

struct ProjectEditTests {
  private let opened = Project(
    path: "/dev/app", name: "App", customName: true, folders: ["/dev/app", "/dev/kit"], missing: false,
    lastOpenedAt: 0, ignoreRepositories: ["vendor/a"])

  /// The same project after someone changed it on the computer.
  private var changed: Project {
    var project = opened
    project.name = "Renamed"
    project.folders = ["/dev/app", "/dev/kit", "/dev/docs"]
    project.ignoreRepositories = ["vendor/a", "vendor/b"]
    return project
  }

  @Test func changingOnlyTheIconSendsOnlyTheIcon() {
    var edit = ProjectEdit()
    #expect(edit.patch(for: changed).isEmpty)
    edit.setIcon(.emoji("🦊"), on: opened)
    var expected = ProjectPatch()
    expected.icon = .set(.emoji("🦊"))
    #expect(edit.patch(for: changed) == expected)
    #expect(edit.name(of: changed) == "Renamed")
    #expect(edit.folders(of: changed) == ["/dev/app", "/dev/kit", "/dev/docs"])
    #expect(edit.ignored(of: changed) == ["vendor/a", "vendor/b"])
  }

  @Test func foldersAndIgnoredRepositoriesAreAddedToAndRemovedFromWhatTheProjectHasNow() {
    var edit = ProjectEdit()
    edit.addFolder("/dev/web", to: opened)
    edit.removeFolder("/dev/kit/", from: opened)
    edit.removeFolder("/dev/app", from: opened)
    edit.ignore("vendor/c", in: opened)
    edit.restore("vendor/a", in: opened)
    let patch = edit.patch(for: changed)
    #expect(patch.folders == .set(["/dev/app", "/dev/docs", "/dev/web"]))
    #expect(patch.ignoreRepositories == .set(["vendor/b", "vendor/c"]))
    #expect(patch.name == .unchanged)
  }

  @Test func undoingAChangeSendsNothing() {
    var edit = ProjectEdit()
    edit.setName("Ap", on: opened)
    edit.setName("App", on: changed)
    edit.setIcon(.emoji("🦊"), on: opened)
    edit.setIcon(nil, on: changed)
    edit.addFolder("/dev/web", to: opened)
    edit.removeFolder("/dev/web", from: opened)
    edit.removeFolder("/dev/kit", from: opened)
    edit.addFolder("/dev/kit", to: opened)
    edit.ignore("vendor/c", in: opened)
    edit.restore("vendor/c", in: opened)
    #expect(edit == ProjectEdit())
    #expect(edit.patch(for: changed).isEmpty)
  }

  @Test func aNameTypedIsSentTrimmedAndAnEmptyOneGivesTheFolderName() {
    var edit = ProjectEdit()
    edit.setName("  Mine ", on: opened)
    #expect(edit.patch(for: changed).name == .set("Mine"))
    edit.setName("", on: opened)
    #expect(edit.patch(for: changed).name == .set(nil))
    edit.setName("App ", on: opened)
    #expect(edit.name(of: opened) == "App ")
    #expect(edit.name(of: changed) == "Renamed")
    #expect(edit.patch(for: changed).isEmpty)
  }

  @Test func whatTheComputerAlreadyDidIsNotSentAgain() {
    var edit = ProjectEdit()
    edit.addFolder("/dev/docs", to: opened)
    edit.ignore("vendor/b", in: opened)
    edit.setName("Renamed", on: opened)
    #expect(edit.patch(for: changed).isEmpty)
  }

  @Test func windowsPathsMatchWhateverTheirCaseAndSlashes() {
    let windows = Project(
      path: #"C:\dev\app"#, name: "app", folders: [#"C:\dev\app"#, #"C:\dev\Kit"#], missing: false,
      lastOpenedAt: 0, ignoreRepositories: ["Vendor/A"])
    var edit = ProjectEdit()
    edit.removeFolder("c:/dev/kit", from: windows)
    edit.restore("vendor/a", in: windows)
    #expect(edit.patch(for: windows).folders == .set([#"C:\dev\app"#]))
    #expect(edit.patch(for: windows).ignoreRepositories == .set([]))
  }
}
