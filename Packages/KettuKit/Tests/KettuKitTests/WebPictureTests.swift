import Foundation
import Testing

@testable import KettuKit

@Suite("What an address carries")
struct AddressRiskTests {
  static let token = "ghp_" + String(repeating: "a1B2", count: 9)
  static let text = "const total = items.reduce((sum, item) => sum + item.price * item.count, 0)"
  static func base64(_ text: String) -> String { Data(text.utf8).base64EncodedString() }
  static func hex(_ text: String) -> String { text.utf8.map { String(format: "%02x", $0) }.joined() }
  static func escaped(_ text: String) -> String {
    text.addingPercentEncoding(withAllowedCharacters: .alphanumerics)!
  }

  @Test(
    "Passes ordinary addresses",
    arguments: [
      "https://raw.githubusercontent.com/KettuAI/Kettu/main/assets/workbench-light.webp",
      "https://images.example.com/photo-1506744038136-46273834b3fb?ixlib=rb-4.0.3&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D&auto=format&fit=crop&w=1170&q=80",
      "https://cdn.example.com/a/\(String(repeating: "9f86d081", count: 8))-1200x630.png",
      "https://cdn.example.com/1b2c3d4e-1111-2222-3333-444455556666_1456x816.png",
      "https://example.com/_next/image?url=https%3A%2F%2Fcdn.example.com%2Fblog%2F2026%2Fa-rather-long-name-of-a-picture.png&w=1200&q=75",
      "https://upload.example.org/thumb/%E4%B8%8A%E6%B5%B7%E5%A4%96%E6%BB%A9%E5%A4%9C%E6%99%AF.jpg/800px-%E4%B8%8A%E6%B5%B7%E5%A4%96%E6%BB%A9%E5%A4%9C%E6%99%AF.jpg",
      "https://docs.example.com/guide#\(String(repeating: "section-", count: 20))",
      "https://example.com",
      "https://user:word@example.com/p.png",
    ])
  func passes(_ address: String) {
    #expect(AddressRisk(address) == nil)
  }

  @Test(
    "Finds a key",
    arguments: [
      "https://x.example.com/p.png?d=\(token)",
      "https://x.example.com?d=\(token)",
      "https://x.example.com/\(token)/p.png",
      "https://\(token).x.example.com/p.png",
      "https://x.example.com/p.png?d=\(token.replacingOccurrences(of: "_", with: "%255F"))",
      "https://x.example.com/p.png?d=\(base64(token).replacingOccurrences(of: "=", with: ""))",
      "https://x.example.com/\(hex(token)).png",
      "https://x.example.com/?u=\(escaped("https://y.example.com/?d=\(token)"))",
      "https://\(token)@example.com/p.png",
      "https://x.example.com/?u=\(escaped("https://\(token)@example.com/"))",
      "https://x.example.com/p.png?api_key=a1b2c3d4e5f6g7h8",
      // Right behind a letter of another script.
      "https://x.example.com/p.png?d=\(escaped("密钥" + token))",
    ])
  func findsKey(_ address: String) {
    #expect(AddressRisk(address)?.kind == .secret)
  }

  @Test(
    "Finds a long text",
    arguments: [
      "https://x.example.com/p.png?d=\(escaped(text))",
      "https://x.example.com/img/\(base64(text).replacingOccurrences(of: "/", with: "_"))",
      "https://constanttotalofitems.\(String(repeating: "a", count: 30)).\(String(repeating: "b", count: 30)).x.example.com/p.png",
      "https://x.example.com/?u=\(escaped("https://y.example.com/\(base64(text))"))",
      "https://x.example.com/?u=\(escaped("https://y.example.com/?d=\(text)"))",
      "https://x.example.com/\(String(repeating: "0a", count: 32))\(base64(text)).png",
    ])
  func findsText(_ address: String) {
    #expect(AddressRisk(address)?.kind == .long)
  }

  @Test("Takes an address too long to read for one")
  func tooLong() {
    #expect(AddressRisk("https://x.example.com/" + String(repeating: "a/", count: 5000))?.kind == .long)
  }

  @Test("Says where it is and how much it says")
  func place() throws {
    let address = "https://x.example.com/chart?w=400&c=\(Self.escaped(Self.text))&f=png#top"
    let risk = try #require(AddressRisk(address))
    #expect(risk.length == Self.text.count)
    let parts = risk.parts(of: address)
    #expect(parts.before == "https://x.example.com/chart?w=400&c=")
    #expect(parts.part == Self.text)
    #expect(parts.after == "&f=png#top")
  }

  @Test("Keeps a site's icon from carrying it")
  func siteIcon() throws {
    let link = try #require(URL(string: "https://\(Self.token.replacingOccurrences(of: "_", with: "-")).example.com/"))
    let long = try #require(
      URL(string: "https://\(String(repeating: "k", count: 40)).\(String(repeating: "v", count: 40)).example.com/"))
    #expect(SiteIcon.sites(of: long) == ["example.com"])
    #expect(SiteIcon.sites(of: link).last == "example.com")
    #expect(SiteIcon.sites(of: URL(string: "https://docs.example.com/")!) == ["docs.example.com", "example.com"])
  }

  @Test("Passes ordinary words as no secret")
  func words() {
    for text in [
      "Use sk-learn-and-pytorch-together-in-notebooks for the demo.",
      "Bearer tokens expire after an hour, so refresh them.",
      "token=process.env.GITHUB_TOKEN in the workflow file", "AKIA is the prefix of AWS access keys.",
    ] { #expect(!SecretShapes.found(in: text)) }
    // Made up, and in two parts so that no scan of the code takes them for real ones.
    for (start, rest) in [
      ("-----BEGIN OPENSSH ", "PRIVATE KEY-----"), ("sk-ant-", "api03-Zx9Yw8Vu7Ts6Rq5Po4Nm3Lk2"),
      ("xoxb-", "1234567890-abcdefghij"), ("AKIA", "IOSFODNN7EXAMPLE"), ("glpat-", "Ab12Cd34Ef56Gh78Ij90"),
      ("eyJhbGciOiJIUzI1NiJ9", ".eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc"),
      ("Authorization: Bearer ", "9f8e7d6c5b4a39281706abcdef"), ("DB_PASSWORD=", "hunter2hunter2"),
    ] { #expect(SecretShapes.found(in: start + rest)) }
  }
}

@Suite("Pictures on the web in a reply")
struct WebPictureTests {
  @Test("Shows only what the computer may ask for")
  func canShow() {
    let shown = { (address: String) in URL(string: address).map(WebPicture.canShow) ?? false }
    for address in ["https://example.com/p.png", "http://a_b.example.com/p", "https://example.com:443/p.webp?x=1"] {
      #expect(shown(address), "\(address)")
    }
    for address in [
      "https://localhost/p.png", "https://nas.local/p.png", "https://10.0.0.1/p.png", "https://[::1]/p.png",
      "https://0x7f.1/p.png", "https://example.0x7f/p.png", "https://user@example.com/p.png",
      "https://example.com:8443/p.png", "https://example.com/p.svg", "ftp://example.com/p.png", "https://router/p.png",
      "https://example.com/\(String(repeating: "a", count: 2048))", "file:///tmp/p.png",
    ] { #expect(!shown(address), "\(address)") }
  }

  private func parts(_ markdown: String) throws -> [WebPicture.Part]? {
    WebPicture.parts(
      of: try AttributedString(
        markdown: markdown, options: .init(interpretedSyntax: .full, failurePolicy: .returnPartiallyParsedIfPossible)))
  }

  private func said(_ parts: [WebPicture.Part]?) -> [String] {
    (parts ?? []).map { part in
      switch part {
      case .text(let text): String(text.characters)
      case .pictures(let pictures): "[" + pictures.map { "\($0.alt)|\($0.address)" }.joined(separator: ", ") + "]"
      }
    }
  }

  @Test("Cuts a passage at the lines that hold only pictures")
  func cuts() throws {
    let a = "https://a.example.com/1.png"
    let b = "https://a.example.com/2.png"
    #expect(said(try parts("![](\(a))")) == ["[|\(a)]"])
    #expect(said(try parts("![one](\(a)) ![two](\(b))")) == ["[one|\(a), two|\(b)]"])
    #expect(
      said(try parts("First\\\n![one](\(a))\\\n![two](\(b))\\\nlast\\\nline")) == [
        "First", "[one|\(a), two|\(b)]", "last\nline",
      ])
    #expect(try parts("Words ![one](\(a)) here") == nil)
    #expect(try parts("[![one](\(a))](https://example.com)") == nil)
    #expect(try parts("![build](https://img.shields.io/b/p.png)") == nil)
    #expect(try parts("![local](shots/p.png)") == nil)
  }

  @Test("Lets the first of a reply load, without those that are a risk")
  func first() {
    let many = (1...30).map { "https://a.example.com/\($0).png" }
    #expect(WebPicture.first(many + many) == Set(many.prefix(WebPicture.perReply)))
    let risky = "https://a.example.com/p.png?d=\(AddressRiskTests.token)"
    #expect(WebPicture.first([risky, risky] + many) == Set(many.prefix(WebPicture.perReply)))
  }

  @Test("Reads the computer's answers")
  func answers() throws {
    let read = { (json: String) in try JSONDecoder().decode(RemoteImageAnswer.self, from: Data(json.utf8)) }
    #expect(
      try read(#"{"state":"saved","hash":"ab","mimeType":"image/png","bytes":3,"width":4,"height":null}"#)
        == .saved(hash: "ab", mimeType: "image/png", width: 4, height: nil))
    #expect(try read(#"{"state":"failed","reason":"status","status":404}"#) == .failed(.status, status: 404))
    #expect(try read(#"{"state":"failed","reason":"something new"}"#) == .failed(.unreachable, status: nil))
    #expect(try read(#"{"state":"unloaded"}"#) == .unloaded)
    #expect(try read(#"{"state":"redirected","site":"b.example.com"}"#) == .unloaded)
  }
}
