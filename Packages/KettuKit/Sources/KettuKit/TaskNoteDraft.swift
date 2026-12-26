import Foundation

/// The note being written for a task, which outlives the field it is written in.
public enum TaskNoteDraft {
  /// What stays once the computer took `sent`: nothing, unless other words were written while it was
  /// on its way.
  public static func kept(_ draft: String?, after sent: String) -> String? {
    draft?.trimmingCharacters(in: .whitespacesAndNewlines) == sent ? nil : draft
  }
}
