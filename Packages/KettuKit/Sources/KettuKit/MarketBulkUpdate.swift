import Foundation

/// How one item of "Update all" ended.
public enum MarketUpdateOutcome: Equatable, Sendable {
  case updated
  /// Left as it was, or waiting, until the user looks at it.
  case needsReview
  case failed(String)
  /// Nothing to do, or already under way.
  case skipped
}

/// What a whole "Update all" run did, keeping failures and reviews apart from what was updated.
public struct MarketUpdateReport: Equatable, Sendable {
  public struct Failure: Equatable, Sendable {
    public var name: String
    public var reason: String
  }

  public private(set) var updated = 0
  public private(set) var needsReview: [String] = []
  public private(set) var failed: [Failure] = []

  public init() {}

  public var needsAttention: Bool { !needsReview.isEmpty || !failed.isEmpty }

  public mutating func add(_ outcome: MarketUpdateOutcome, name: String) {
    switch outcome {
    case .updated: updated += 1
    case .needsReview: needsReview.append(name)
    case .failed(let reason): failed.append(Failure(name: name, reason: reason))
    case .skipped: break
    }
  }
}

/// Whether a server's new version can be applied without the user seeing it first.
public enum McpUpdateReview {
  /// True when the new version asks for a key or setting (as the desktop's `asksFirst`), or runs
  /// something else than what is installed: another command, argument, address, environment or
  /// sign-in. A package's version moving on in an argument is not something else.
  public static func isNeeded(from installed: McpSpec, to next: McpSpec) -> Bool {
    !next.inputs.isEmpty || unversioned(installed.json) != unversioned(next.json)
  }

  private static let packageRunners: Set<String> = ["npx", "bunx", "pnpx", "uvx", "pipx"]

  private static let containerSwitches: Set<String> = [
    "--rm", "--init", "--interactive", "--tty", "--detach", "--privileged", "--read-only", "--no-healthcheck",
    "--oom-kill-disable", "--publish-all", "--quiet", "--sig-proxy",
  ]

  /// Where the image stands in a container's arguments: behind `run` and its options. An option not
  /// known to stand alone takes the argument behind it along.
  private static func imageIndex(_ args: [String]) -> Int? {
    guard var index = args.firstIndex(of: "run").map({ $0 + 1 }) else { return nil }
    while index < args.count, args[index].hasPrefix("-") {
      let option = args[index]
      // One-letter options may be written together, as in `-dit`; the first one that takes a value has
      // it attached (`-itv/a:/b`) unless it comes last (`-itv /a:/b`).
      let letters = option.hasPrefix("--") ? "" : option.dropFirst().drop(while: "ditPq".contains)
      let alone =
        option.contains("=") || containerSwitches.contains(option)
        || (!option.hasPrefix("--") && letters.count != 1)
      index += alone ? 1 : 2
    }
    return index < args.count ? index : nil
  }

  /// Only the package itself loses its version: the first argument of a package runner that is no
  /// option, and a container's image. The same ending elsewhere may be a host or a path.
  private static func unversioned(_ spec: JSONValue) -> JSONValue {
    guard case .object(var object) = spec, case .array(let args)? = object["args"],
      let command = object["command"]?.stringValue
    else { return spec }
    let isContainer = command == "docker" || command == "podman"
    guard isContainer || packageRunners.contains(command) else { return spec }
    let skipped: Set<String> = ["run", "--"]
    let package =
      isContainer
      ? imageIndex(args.map { $0.stringValue ?? "" })
      : args.firstIndex { arg in
        arg.stringValue.map { !$0.hasPrefix("-") && !skipped.contains($0) } ?? false
      }
    object["args"] = .array(
      args.enumerated().map { index, arg in
        guard let text = arg.stringValue, index == package, !text.contains("://") else { return arg }
        // `pkg@1.2.3`, `pkg==1.2.3`, `image:1.2`; an address such as `10.0.0.1` stays as it is.
        return .string(
          text.replacingOccurrences(
            of: #"(@|==|:)v?\d+\.\d+(\.\d+)?([-+][0-9A-Za-z.]+)?$"#, with: "$1*", options: .regularExpression))
      })
    return .object(object)
  }
}
