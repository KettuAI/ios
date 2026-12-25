import Foundation

/// What the computer says can be done about a failed plan-limits read (`limitsErrorAction`).
public struct LimitsErrorAction: Codable, Hashable, Sendable {
  /// `verify-account`: the vendor wants the account verified first.
  public var kind: String
  public var url: String?
  public var learnMoreUrl: String?

  public init(kind: String, url: String? = nil, learnMoreUrl: String? = nil) {
    self.kind = kind
    self.url = url
    self.learnMoreUrl = learnMoreUrl
  }
}

/// What a failed plan-limits read comes down to, by the rules of the desktop's
/// `classifyQuotaReadError` (`src/shared/plan-quota.ts`), so both word one error the same way.
public enum PlanLimitFailureKind: Hashable, Sendable {
  case verifyAccount
  case network
  case auth
  case unknown

  /// The computer's error text, in English or Chinese, and the action it came with.
  public init(_ error: String, action: LimitsErrorAction? = nil) {
    let text = error.trimmingCharacters(in: .whitespacesAndNewlines)
    self =
      if action?.kind == "verify-account" || Self.verify.matches(text) {
        .verifyAccount
      } else if Self.networkWords.matches(text) {
        .network
      } else if Self.signIn.matches(text) {
        .auth
      } else {
        .unknown
      }
  }

  private static let verify = Pattern(
    #"\bVALIDATION_REQUIRED\b|verify\s+your\s+account|account\s+verification|\bnot\s+eligible\b"#)

  private static let networkWords = Pattern(
    [
      #"\b(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ECONNABORTED|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|EPIPE"#,
      #"|ERR_SOCKET_CLOSED|ERR_SSL_[A-Z0-9_]+|CERT_[A-Z0-9_]+|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN"#,
      #"|UNABLE_TO_VERIFY_LEAF_SIGNATURE|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT"#,
      #"|UND_ERR_SOCKET)\b|\b(?:unexpected\s+eof|eof)\b|tls\s+handshake\s+timeout|i\/o\s+timeout|timed\s+out"#,
      #"|context\s+deadline\s+exceeded|client\.timeout|request\s+timeout|gateway\s+timeout"#,
      #"|connection\s+(?:reset|refused|closed|aborted|timed\s*out)|broken\s+pipe|socket\s+(?:hang\s+up|closed|reset)"#,
      #"|no\s+such\s+host|temporary\s+failure\s+in\s+name\s+resolution|getaddrinfo"#,
      #"|network\s+(?:is\s+unreachable|unreachable|error)|host\s+is\s+unreachable|no\s+route\s+to\s+host|dial\s+tcp"#,
      #"|proxyconnect|proxy\s+(?:error|connection|timeout|unreachable|authentication)"#,
      #"|tunneling\s+socket\s+could\s+not\s+be\s+established|error\s+connecting\s+to|fetch\s+failed"#,
      #"|failed\s+to\s+fetch|ssl\s+(?:error|handshake)|certificate\s+(?:error|expired|verify\s+failed)"#,
      #"|bad\s+gateway|service\s+unavailable|\bHTTP(?:\/[\d.]+)?\s+50[234]\b"#,
      #"|\b50[234]\s+(?:Bad\s+Gateway|Service\s+Unavailable|Gateway\s+Timeout)\b"#,
      #"|gave\s+no\s+(?:plan\s+limits|answer)\s+within\s+\d+\s*s|did\s+not\s+answer\b.*?\bwithin\s+\d+\s*s"#,
      #"|在\s*\d+\s*秒内没有给出套餐限额|没有在\s*\d+\s*秒内(?:给出回复|响应)"#,
    ].joined())

  private static let signIn = Pattern(
    [
      #"\bHTTP(?:\/[\d.]+)?\s+401\b|\bstatus(?:\s+code)?[:=\s]+401\b|\b401\s+Unauthorized\b|\bUNAUTHENTICATED\b"#,
      #"|\bunauthorized(?:_client)?\b|\binvalid_(?:grant|token|client)\b|\bdeleted_client\b"#,
      #"|token\s+(?:has\s+been\s+)?(?:expired|revoked|invalid)|refresh\s+token\s+was\s+rejected"#,
      #"|session\s+(?:has\s+)?expired|sign-in\s+has\s+expired|authentication\s+(?:required|failed|expired)"#,
      #"|not\s+signed\s+in|is\s+signed\s+out|\bsigned\s+out\b|sign\s+in\s+(?:again|required|to\s+view)"#,
      #"|please\s+sign\s+in|login\s+(?:required|expired)|re-?authenticate"#,
      #"|oauth2:\s*(?:token\s+expired|cannot\s+fetch\s+token|failed\s+to\s+refresh)"#,
      #"|已登出|登录已过期|登录已失效|请重新登录|尚未登录|未登录|请先登录|刷新令牌被\s*Google\s*拒绝"#,
    ].joined())

  /// A JavaScript regular expression with the `i` flag, read the way JavaScript reads it: its `\b`
  /// counts only ASCII letters as part of a word, so a code right after Chinese text still matches.
  private struct Pattern: Sendable {
    private let regex: NSRegularExpression?

    init(_ source: String) {
      let word = "[A-Za-z0-9_]"
      let boundary = "(?:(?<!\(word))(?=\(word))|(?<=\(word))(?!\(word)))"
      regex = try? NSRegularExpression(
        pattern: source.replacingOccurrences(of: #"\b"#, with: boundary), options: .caseInsensitive)
    }

    func matches(_ text: String) -> Bool {
      regex?.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil
    }
  }
}
