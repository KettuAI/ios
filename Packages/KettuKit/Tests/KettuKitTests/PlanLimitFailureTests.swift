import Foundation
import Testing

@testable import KettuKit

/// The samples of the desktop's `classifyQuotaReadError` tests, and errors the computer sends.
@Suite struct PlanLimitFailureTests {
  @Test(arguments: [
    "agents.refreshLimits failed: HostError: agy1 没能读出套餐限额：Error: Eligibility check failed: "
      + "Post \"https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist\": EOF",
    "Get \"https://api.anthropic.com/api/oauth/usage\": dial tcp 160.79.104.10:443: i/o timeout",
    "proxyconnect tcp: dial tcp 127.0.0.1:7890: connect: connection refused",
    "getaddrinfo ENOTFOUND chatgpt.com",
    "agy1 在 30 秒内没有给出套餐限额",
    "Antigravity 在 30 秒内没有给出套餐限额",
    "request failed: UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: self-signed certificate",
    "connection reset by peer",
    "dial tcp: lookup api.anthropic.com: no such host",
    "HTTP 503 Service Unavailable",
    "读取失败ECONNRESET",
  ])
  func network(_ error: String) {
    #expect(PlanLimitFailureKind(error) == .network)
  }

  @Test(arguments: [
    "Error: Your current account is not eligible for this feature.",
    "VALIDATION_REQUIRED: request timed out",
    "Please verify your account (network error, HTTP 502)",
  ])
  func verifyAccount(_ error: String) {
    #expect(PlanLimitFailureKind(error) == .verifyAccount)
  }

  @Test func verifyAccountByTheHostsAction() {
    let action = LimitsErrorAction(kind: "verify-account", url: "https://accounts.google.com/")
    #expect(PlanLimitFailureKind("request timed out", action: action) == .verifyAccount)
    #expect(PlanLimitFailureKind("request timed out", action: LimitsErrorAction(kind: "other")) == .network)
  }

  @Test(arguments: [
    "HTTP 401 Unauthorized",
    "agy1 is signed out. Sign in again to read its plan limits.",
    "agy1 已登出。请重新登录后再读取套餐限额。",
    "agy1 的刷新令牌被 Google 拒绝（invalid_grant）。",
    "oauth2: token expired and refresh token is not set",
    "Codex 没能读出套餐限额：请重新登录",
  ])
  func auth(_ error: String) {
    #expect(PlanLimitFailureKind(error) == .auth)
  }

  /// A certificate the computer cannot check is nothing to verify on the account, though the
  /// desktop's words do not name this one as a network error either.
  @Test(arguments: [
    "", "   ",
    "Claude Code could not read its plan limits: unable to verify the first certificate",
    "agy1 没能读出套餐限额：Error: Eligibility check failed: Antigravity is not available in your region.",
  ])
  func unknown(_ error: String) {
    #expect(PlanLimitFailureKind(error) == .unknown)
  }

  @Test func agentDecodesTheAction() throws {
    let json = """
      {"id":"antigravity","name":"Antigravity","state":"ready","limits":[],"limitsError":"x",
       "limitsErrorAction":{"kind":"verify-account","url":"https://accounts.google.com/"}}
      """
    let agent = try JSONDecoder().decode(AgentStatus.self, from: Data(json.utf8))
    #expect(agent.limitsErrorAction?.kind == "verify-account")
  }
}
