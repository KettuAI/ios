import Foundation
import Testing

@testable import KettuKit

private func communityItem(_ id: String, name: String = "Item") -> CommunityItem {
  CommunityItem(
    id: id, handle: "kettu", slug: id, name: name, kind: "skill", description: "Desc",
    visibility: .everyone, updatedAt: "2026-12-26T00:00:00Z")
}

@Suite struct MarketCommunityStateTests {
  @Test func failedCommunityLoadStaysUnreadAndRetries() {
    var pages = CommunityPages()

    let first = pages.beginLoad(refresh: false)
    #expect(first != nil)
    #expect(pages.loading)

    pages.failLoad(token: first!, error: "The connection dropped.")
    #expect(!pages.loading)
    #expect(!pages.read)
    #expect(pages.error == "The connection dropped.")

    // Reconnecting or revisiting runs with refresh: false and must retry instead of early-returning.
    let retry = pages.beginLoad(refresh: false)
    #expect(retry != nil)
    #expect(pages.loading)
    #expect(pages.error == nil)

    let item = communityItem("s1", name: "Helper")
    pages.finishLoad(
      token: retry!,
      page: CommunityDirectory(signedIn: true, items: [item], next: "cursor-2", yours: [], error: nil))
    #expect(!pages.loading)
    #expect(pages.read)
    #expect(pages.error == nil)
    #expect(pages.items == [item])
    #expect(pages.next == "cursor-2")

    // Once cleanly read, a non-refresh call skips re-reading.
    #expect(pages.beginLoad(refresh: false) == nil)
  }

  @Test func cancelledCommunityLoadLeavesNoErrorAndRetries() {
    var pages = CommunityPages()
    let token = pages.beginLoad(refresh: false)!
    pages.cancelLoad(token: token)

    #expect(!pages.loading)
    #expect(!pages.read)
    #expect(pages.error == nil)
    #expect(pages.beginLoad(refresh: false) != nil)
  }

  @Test func refreshFailurePreservesPreviouslyReadItems() {
    var pages = CommunityPages()
    let item = communityItem("s1", name: "Saved")
    let own = communityItem("s2", name: "Mine")
    let initial = pages.beginLoad(refresh: false)!
    pages.finishLoad(
      token: initial,
      page: CommunityDirectory(signedIn: true, items: [item], next: "c2", yours: [own], error: nil))

    let refresh = pages.beginLoad(refresh: true)!
    #expect(pages.items == [item])
    #expect(pages.yours == [own])

    pages.failLoad(token: refresh, error: "Timed out")
    #expect(!pages.loading)
    #expect(pages.read)
    #expect(pages.error == "Timed out")
    #expect(pages.items == [item])
    #expect(pages.yours == [own])
    #expect(pages.next == "c2")

    // Reconnecting after a failed refresh retries because error is non-nil.
    #expect(pages.beginLoad(refresh: false) != nil)
  }

  @Test func directoryErrorWithoutItemsDoesNotLatchUnreadAndPreservesReadItems() {
    var unread = CommunityPages()
    let t1 = unread.beginLoad(refresh: false)!
    unread.finishLoad(
      token: t1,
      page: CommunityDirectory(signedIn: false, items: [], next: nil, yours: [], error: "Upstream unavailable"))
    #expect(!unread.read)
    #expect(unread.error == "Upstream unavailable")
    #expect(unread.beginLoad(refresh: false) != nil)

    var loaded = CommunityPages()
    let item = communityItem("s1")
    let t2 = loaded.beginLoad(refresh: false)!
    loaded.finishLoad(
      token: t2,
      page: CommunityDirectory(signedIn: true, items: [item], next: nil, yours: [], error: nil))
    let t3 = loaded.beginLoad(refresh: true)!
    loaded.finishLoad(
      token: t3,
      page: CommunityDirectory(signedIn: true, items: [], next: nil, yours: [], error: "Service busy"))
    #expect(loaded.read)
    #expect(loaded.items == [item])
    #expect(loaded.error == "Service busy")
  }

  @Test func refreshPlanKeepsBrowseScopesAndActiveQueryWithoutDroppingThemFirst() {
    let all = CommunityScope(kind: nil, query: nil)
    let themes = CommunityScope(kind: "theme", query: nil)
    let activeSearch = CommunityScope(kind: nil, query: "git")
    let staleSearch = CommunityScope(kind: nil, query: "old")

    let plan = CommunityPages.refreshPlan(existing: [all, themes, activeSearch, staleSearch], active: activeSearch)
    #expect(Set(plan.refresh) == Set([all, themes, activeSearch]))
    #expect(plan.drop == [staleSearch])
  }

  @Test func supersededCommunityLoadCannotOverwriteNewerResult() {
    var pages = CommunityPages()
    let first = pages.beginLoad(refresh: false)!
    let second = pages.beginLoad(refresh: true)!
    let item = communityItem("s1")
    pages.finishLoad(
      token: second,
      page: CommunityDirectory(signedIn: true, items: [item], next: nil, yours: [], error: nil))

    pages.failLoad(token: first, error: "Stale error")
    #expect(pages.read)
    #expect(pages.error == nil)
    #expect(pages.items == [item])
  }

  @Test func accountLoadFailureAndCancelDoNotLatchLoadedAndKeepExistingAccountOnRefresh() {
    var state = MarketAccountLoadState()

    // Failed initial load leaves loaded = false and records error.
    let first = state.beginLoad(refresh: false)!
    state.failLoad(token: first, error: "Host offline")
    #expect(!state.loaded)
    #expect(!state.loading)
    #expect(state.error == "Host offline")
    #expect(state.account == nil)

    // Cancelled retry leaves no error and remains unloaded.
    let cancelled = state.beginLoad(refresh: false)!
    state.cancelLoad(token: cancelled)
    #expect(!state.loaded)
    #expect(!state.loading)
    #expect(state.error == nil)

    // Confirmed signed-out answer sets loaded = true with nil account.
    let signedOut = state.beginLoad(refresh: false)!
    let appliedSignedOut = state.finishLoad(token: signedOut, account: nil)
    #expect(appliedSignedOut)
    #expect(state.loaded)
    #expect(state.account == nil)
    #expect(state.error == nil)

    // Signed-in answer sets account and loaded = true.
    let acct = MarketAccount(name: "Alex", email: "alex@example.com")
    let signedIn = state.beginLoad(refresh: true)!
    let appliedSignedIn = state.finishLoad(token: signedIn, account: acct)
    #expect(appliedSignedIn)
    #expect(state.loaded)
    #expect(state.account == acct)
    #expect(state.error == nil)

    // Refresh failure preserves the already-loaded account alongside the error.
    let failedRefresh = state.beginLoad(refresh: true)!
    state.failLoad(token: failedRefresh, error: "Connection dropped")
    #expect(state.loaded)
    #expect(state.account == acct)
    #expect(state.error == "Connection dropped")
  }
}
