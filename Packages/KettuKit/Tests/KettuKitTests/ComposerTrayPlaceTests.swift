import KettuKit
import Testing

@Suite("ComposerTrayPlace")
struct ComposerTrayPlaceTests {
  @Test func prioritizesProjectNameOverHostNameWhileKeepingMetricsIntact() {
    // Inside the leading place block, icons stay fixed, project name beats host name.
    #expect(ComposerTrayPlaceLayout.iconPriority > ComposerTrayPlaceLayout.projectNamePriority)
    #expect(ComposerTrayPlaceLayout.projectNamePriority > ComposerTrayPlaceLayout.hostNamePriority)

    // In the outer tray row, trailing status/metrics never clip to make room for leading text,
    // and Bot managed projects still outrank the host button.
    #expect(ComposerTrayPlaceLayout.connectionBadgePriority > ComposerTrayPlaceLayout.metricsPriority)
    #expect(ComposerTrayPlaceLayout.metricsPriority > ComposerTrayPlaceLayout.botProjectsPriority)
    #expect(ComposerTrayPlaceLayout.botProjectsPriority > ComposerTrayPlaceLayout.placePriority)
    #expect(ComposerTrayPlaceLayout.placePriority > ComposerTrayPlaceLayout.spacerPriority)
  }

  @Test func formatsAccessibilityLabelFromHostAndProjectNames() {
    #expect(
      ComposerTrayPlaceLayout.accessibilityLabel(hostName: "MacBook Pro", projectName: "KettuAI")
        == "MacBook Pro, KettuAI"
    )
    #expect(
      ComposerTrayPlaceLayout.accessibilityLabel(hostName: "  Studio  ", projectName: "  ios  ")
        == "Studio, ios"
    )
    #expect(
      ComposerTrayPlaceLayout.accessibilityLabel(hostName: "Mac mini", projectName: nil)
        == "Mac mini"
    )
    #expect(
      ComposerTrayPlaceLayout.accessibilityLabel(hostName: "Mac mini", projectName: "   ")
        == "Mac mini"
    )
    #expect(
      ComposerTrayPlaceLayout.accessibilityLabel(hostName: "", projectName: "KettuAI")
        == "KettuAI"
    )
    #expect(
      ComposerTrayPlaceLayout.accessibilityLabel(hostName: " ", projectName: "")
        == ""
    )
  }

  @Test func foldsTrayOnlyWhenDockedKeyboardIsVisible() {
    // 焦点仍停留在输入框但系统软键盘已被 Face ID 等弹窗收起时，不得折叠底部主机与项目栏。
    #expect(!ComposerTrayPlaceLayout.shouldFoldTray(keyboardVisible: false, focused: true))
    #expect(!ComposerTrayPlaceLayout.shouldFoldTray(keyboardVisible: false, focused: false))
    #expect(ComposerTrayPlaceLayout.shouldFoldTray(keyboardVisible: true, focused: true))
    #expect(ComposerTrayPlaceLayout.shouldFoldTray(keyboardVisible: true, focused: false))
    // 未挂载键盘观察器时回退到焦点态。
    #expect(ComposerTrayPlaceLayout.shouldFoldTray(keyboardVisible: nil, focused: true))
    #expect(!ComposerTrayPlaceLayout.shouldFoldTray(keyboardVisible: nil, focused: false))
  }

  @Test func normalizesPosixWindowsAndUncPaths() {
    #expect(SessionLocationInfo.normalizePath("  /Users/dev/KettuAI///  ") == "/Users/dev/KettuAI")
    #expect(SessionLocationInfo.normalizePath("///") == "/")
    #expect(SessionLocationInfo.normalizePath("C:\\Users\\dev\\KettuAI\\") == "C:\\Users\\dev\\KettuAI")
    #expect(SessionLocationInfo.normalizePath("C:\\\\\\") == "C:\\")
    #expect(SessionLocationInfo.normalizePath("D:///") == "D:/")
    #expect(SessionLocationInfo.normalizePath("\\\\server\\share\\repo\\") == "\\\\server\\share\\repo")
    #expect(SessionLocationInfo.normalizePath("\\\\") == "\\\\")
    #expect(SessionLocationInfo.normalizePath("\\") == "\\")
    #expect(SessionLocationInfo.normalizePath("   ") == "")
  }

  @Test func resolvesFullWorkspaceDetailsAndDeduplicatesIdenticalFolderPath() {
    let regular = SessionLocationInfo.resolve(
      hostName: "Amigoer's MacBook Pro",
      projectName: "Kettu iOS",
      projectPath: "/Users/amigoer/DevProjects/KettuAI/ios/",
      folderPath: "/Users/amigoer/DevProjects/KettuAI/ios",
      branch: "dev"
    )
    #expect(regular.hostName == "Amigoer's MacBook Pro")
    #expect(regular.projectName == "Kettu iOS")
    #expect(regular.projectPath == "/Users/amigoer/DevProjects/KettuAI/ios")
    #expect(regular.worktreePath == nil)
    #expect(regular.branch == "dev")
    #expect(regular.hasAnyDetail)
    #expect(regular.showsProjectDetail)
    #expect(regular.showsSeparatePath)
  }

  @Test func keepsWorktreePathSeparateWhenSessionRunsInWorktree() {
    let worktree = SessionLocationInfo.resolve(
      hostName: "Build Mac",
      projectName: nil,
      projectPath: "/Users/dev/KettuAI/ios",
      folderPath: "/Users/dev/KettuAI/ios-worktrees/fix-48/",
      branch: "fix/48-composer-footer-project-name"
    )
    #expect(worktree.projectName == "ios")
    #expect(worktree.projectPath == "/Users/dev/KettuAI/ios")
    #expect(worktree.worktreePath == "/Users/dev/KettuAI/ios-worktrees/fix-48")
    #expect(worktree.branch == "fix/48-composer-footer-project-name")
    #expect(worktree.showsSeparatePath)
  }

  @Test func derivesWindowsBasenameAndAvoidsRedundantRootPathLine() {
    let windows = SessionLocationInfo.resolve(
      hostName: "Workstation",
      projectName: nil,
      projectPath: "C:\\Projects\\kettu-app\\",
      folderPath: nil,
      branch: nil
    )
    #expect(windows.projectName == "kettu-app")
    #expect(windows.projectPath == "C:\\Projects\\kettu-app")
    #expect(windows.showsSeparatePath)

    let root = SessionLocationInfo.resolve(
      hostName: "Linux Box",
      projectName: "/",
      projectPath: "///",
      folderPath: nil,
      branch: "  "
    )
    #expect(root.projectName == "/")
    #expect(root.projectPath == "/")
    #expect(!root.showsSeparatePath)
    #expect(root.branch == nil)
  }

  @Test func reportsEmptyLocationWhenAllFieldsAreBlank() {
    let empty = SessionLocationInfo.resolve(
      hostName: "  ",
      projectName: "",
      projectPath: " ",
      folderPath: nil,
      branch: nil
    )
    #expect(!empty.hasAnyDetail)
    #expect(!empty.showsProjectDetail)
    #expect(!empty.showsSeparatePath)
  }
}
