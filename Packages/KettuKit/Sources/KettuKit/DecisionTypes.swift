import Foundation

// Visual decision request models matching `src/shared/decision.ts` and `src/shared/thread.ts`.

/// How visual previews inside a decision card can be compared.
public enum DecisionCompareMode: String, Codable, Hashable, Sendable, CaseIterable {
  case swipe
  case side
  case flip

  public init(from decoder: any Decoder) throws {
    let raw = try decoder.singleValueContainer().decode(String.self)
    self = DecisionCompareMode(rawValue: raw) ?? .swipe
  }
}

/// Lifecycle state of a `decision` thread entry.
public enum DecisionStatus: String, Codable, Hashable, Sendable {
  case waiting
  case answered
  case withdrawn
  case expired

  public init(from decoder: any Decoder) throws {
    let raw = try decoder.singleValueContainer().decode(String.self)
    self = DecisionStatus(rawValue: raw) ?? .expired
  }
}

/// Kind of answer submitted to `decisions.answer`.
public enum DecisionAnswerKind: String, Codable, Hashable, Sendable {
  case pick
  case revise
  case none
}

/// Visual preview attached to a decision option: a session blob image, an artifact, or inline HTML.
public enum DecisionOptionPreview: Hashable, Sendable, Codable {
  case image(blobId: String, mime: String, width: Int?, height: Int?, alt: String?)
  case artifact(artifactId: String, version: Int?, path: String?)
  case html(html: String)
  case unsupported(kind: String)

  private enum CodingKeys: String, CodingKey {
    case kind, blobId, mime, width, height, alt, artifactId, version, path, html
  }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    let kind = try c.decode(String.self, forKey: .kind)
    switch kind {
    case "image":
      self = .image(
        blobId: try c.decode(String.self, forKey: .blobId),
        mime: try c.decodeIfPresent(String.self, forKey: .mime) ?? "image/png",
        width: try c.decodeIfPresent(Int.self, forKey: .width),
        height: try c.decodeIfPresent(Int.self, forKey: .height),
        alt: try c.decodeIfPresent(String.self, forKey: .alt))
    case "artifact":
      self = .artifact(
        artifactId: try c.decode(String.self, forKey: .artifactId),
        version: try c.decodeIfPresent(Int.self, forKey: .version),
        path: try c.decodeIfPresent(String.self, forKey: .path))
    case "html":
      self = .html(html: try c.decode(String.self, forKey: .html))
    default:
      self = .unsupported(kind: kind)
    }
  }

  public func encode(to encoder: any Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    switch self {
    case .image(let blobId, let mime, let width, let height, let alt):
      try c.encode("image", forKey: .kind)
      try c.encode(blobId, forKey: .blobId)
      try c.encode(mime, forKey: .mime)
      try c.encodeIfPresent(width, forKey: .width)
      try c.encodeIfPresent(height, forKey: .height)
      try c.encodeIfPresent(alt, forKey: .alt)
    case .artifact(let artifactId, let version, let path):
      try c.encode("artifact", forKey: .kind)
      try c.encode(artifactId, forKey: .artifactId)
      try c.encodeIfPresent(version, forKey: .version)
      try c.encodeIfPresent(path, forKey: .path)
    case .html(let html):
      try c.encode("html", forKey: .kind)
      try c.encode(html, forKey: .html)
    case .unsupported(let kind):
      try c.encode(kind, forKey: .kind)
    }
  }
}

/// One selectable option inside a visual decision card.
public struct DecisionOption: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var label: String
  public var summary: String
  /// What the agent plans to do next if this option is picked.
  public var then: String?
  /// `"current"` when this option represents the existing baseline.
  public var role: String?
  public var recommended: Bool?
  public var preview: DecisionOptionPreview?

  public var isCurrent: Bool { role == "current" }

  public init(
    id: String, label: String, summary: String, then: String? = nil, role: String? = nil,
    recommended: Bool? = nil, preview: DecisionOptionPreview? = nil
  ) {
    self.id = id
    self.label = label
    self.summary = summary
    self.then = then
    self.role = role
    self.recommended = recommended
    self.preview = preview
  }
}

/// Device attribution recorded on an answered decision.
public struct DecisionAnswerDevice: Codable, Hashable, Sendable {
  public var clientId: String
  public var name: String?

  public init(clientId: String, name: String? = nil) {
    self.clientId = clientId
    self.name = name
  }
}

/// The user's recorded answer to a decision request.
public struct DecisionAnswer: Codable, Hashable, Sendable {
  public var kind: DecisionAnswerKind
  public var optionId: String?
  public var note: String?
  public var at: Double
  public var device: DecisionAnswerDevice?
  /// Epoch ms until which `decisions.undo` cancels dispatch locally before reaching the agent.
  public var undoUntil: Double?

  public init(
    kind: DecisionAnswerKind, optionId: String? = nil, note: String? = nil, at: Double,
    device: DecisionAnswerDevice? = nil, undoUntil: Double? = nil
  ) {
    self.kind = kind
    self.optionId = optionId
    self.note = note
    self.at = at
    self.device = device
    self.undoUntil = undoUntil
  }
}

/// Fallback image captured when a decision option has no structured preview.
public struct DecisionFallbackImage: Codable, Hashable, Sendable {
  public var blobId: String
  public var mime: String
  public var width: Int?
  public var height: Int?
  public var alt: String?
}

/// Archived snapshot of a previous round of the same decision.
public struct DecisionSnapshot: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var title: String
  public var prompt: String?
  public var compare: DecisionCompareMode
  public var options: [DecisionOption]
  public var status: DecisionStatus
  public var answer: DecisionAnswer?
  public var withdrawnReason: String?
  public var fallbackImages: [DecisionFallbackImage]?
  public var updatedAt: Double?
}

/// A `decision` entry in a session's thread asking the user to pick among visual/text options.
public struct DecisionEntry: Codable, Hashable, Sendable, Identifiable {
  public var id: String
  public var at: Double?
  public var title: String
  public var prompt: String?
  public var compare: DecisionCompareMode
  public var options: [DecisionOption]
  public var status: DecisionStatus
  public var answer: DecisionAnswer?
  public var withdrawnReason: String?
  public var fallbackImages: [DecisionFallbackImage]?
  public var history: [DecisionSnapshot]?
  public var updatedAt: Double?

  private enum CodingKeys: String, CodingKey {
    case id, at, title, prompt, compare, options, status, answer, withdrawnReason, fallbackImages, history, updatedAt
  }

  public init(
    id: String, at: Double? = nil, title: String, prompt: String? = nil, compare: DecisionCompareMode = .swipe,
    options: [DecisionOption], status: DecisionStatus = .waiting, answer: DecisionAnswer? = nil,
    withdrawnReason: String? = nil, fallbackImages: [DecisionFallbackImage]? = nil,
    history: [DecisionSnapshot]? = nil, updatedAt: Double? = nil
  ) {
    self.id = id
    self.at = at
    self.title = title
    self.prompt = prompt
    self.compare = compare
    self.options = options
    self.status = status
    self.answer = answer
    self.withdrawnReason = withdrawnReason
    self.fallbackImages = fallbackImages
    self.history = history
    self.updatedAt = updatedAt
  }

  public init(from decoder: any Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    at = try c.decodeIfPresent(Double.self, forKey: .at)
    title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
    prompt = try c.decodeIfPresent(String.self, forKey: .prompt)
    compare = try c.decodeIfPresent(DecisionCompareMode.self, forKey: .compare) ?? .swipe
    options = try c.decodeIfPresent([DecisionOption].self, forKey: .options) ?? []
    status = try c.decodeIfPresent(DecisionStatus.self, forKey: .status) ?? .waiting
    answer = try c.decodeIfPresent(DecisionAnswer.self, forKey: .answer)
    withdrawnReason = try c.decodeIfPresent(String.self, forKey: .withdrawnReason)
    fallbackImages = try c.decodeIfPresent([DecisionFallbackImage].self, forKey: .fallbackImages)
    history = try c.decodeIfPresent([DecisionSnapshot].self, forKey: .history)
    updatedAt = try c.decodeIfPresent(Double.self, forKey: .updatedAt)
  }

  /// True while the decision is waiting for the user's answer.
  public var isWaiting: Bool { status == .waiting }

  /// Options ordered with `role == "current"` first, preserving original order otherwise.
  public var orderedOptions: [DecisionOption] {
    let current = options.filter(\.isCurrent)
    let others = options.filter { !$0.isCurrent }
    return current + others
  }

  /// Letter badge (`A`, `B`, `C`, ...) assigned to non-current options in display order; nil for `current`.
  public func optionLetter(for optionId: String) -> String? {
    let letters = ["A", "B", "C", "D", "E", "F", "G", "H"]
    let candidates = orderedOptions.filter { !$0.isCurrent }
    guard let index = candidates.firstIndex(where: { $0.id == optionId }), index < letters.count else {
      return nil
    }
    return letters[index]
  }

  /// Short label used on primary button (`"A"`, `"Current"`, or the option's label).
  public func shortLabel(for option: DecisionOption) -> String {
    if option.isCurrent { return option.label.isEmpty ? "Current" : option.label }
    return optionLetter(for: option.id) ?? option.label
  }

  /// Option pre-selected when opening the dock: recommended option, else first non-current, else first.
  public var defaultOptionId: String? {
    let ordered = orderedOptions
    return ordered.first { $0.recommended == true }?.id
      ?? ordered.first { !$0.isCurrent }?.id
      ?? ordered.first?.id
  }

  /// True when any option carries a visual preview (or fallback images are present).
  public var hasVisualPreviews: Bool {
    options.contains { $0.preview != nil } || !(fallbackImages ?? []).isEmpty
  }

  /// First artifact preview reference, if any option is backed by an artifact.
  public func artifactPreview(preferredOptionId: String? = nil) -> (artifactId: String, version: Int?)? {
    if let preferredOptionId,
      case .artifact(let artifactId, let version, _) = options.first(where: { $0.id == preferredOptionId })?.preview
    {
      return (artifactId, version)
    }
    for option in orderedOptions {
      if case .artifact(let artifactId, let version, _) = option.preview {
        return (artifactId, version)
      }
    }
    return nil
  }

  /// Whether Undo is still available for the answered decision at `nowMs`.
  public func canUndo(nowMs: Double = Date.now.timeIntervalSince1970 * 1000) -> Bool {
    guard status == .answered, let undoUntil = answer?.undoUntil else { return false }
    return undoUntil > nowMs
  }
}

/// Response from `decisions.answer`.
public struct DecisionAnswerResult: Codable, Hashable, Sendable {
  public var answeredAt: Double
  public var undoUntil: Double?
}

/// Response from `decisions.undo`.
public struct DecisionUndoResult: Codable, Hashable, Sendable {
  public var dispatched: Bool
}
