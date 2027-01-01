import Testing

@testable import KettuKit

struct ProjectListingTests {
  @Test func searchLeavesOutArchivedAndMissingProjects() {
    var project = Project(path: "/work/app", name: "app", missing: false, lastOpenedAt: 1)
    #expect(project.isListed && project.isSearchable)
    project.missing = true
    #expect(project.isListed && !project.isSearchable)
    project.missing = false
    project.archivedAt = 2
    #expect(!project.isListed && !project.isSearchable)
  }
}
