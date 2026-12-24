import KettuKit
import KettuTerminal
import SwiftUI
import UIKit

/// The shown terminal's SwiftTerm view. Switching tabs swaps the view in place; each terminal
/// keeps its own, with its scrollback.
struct TerminalScreen: UIViewRepresentable {
  let session: TerminalSession
  /// Takes the keyboard: the terminal accepts typing.
  var focus: Bool
  /// Waits for Face ID, so nothing may type into it.
  let locked: Bool

  func makeUIView(context: Context) -> TerminalHolder { TerminalHolder() }

  func updateUIView(_ holder: TerminalHolder, context: Context) {
    session.view.isLocked = locked
    holder.show(session.view, focus: focus)
  }

  static func dismantleUIView(_ holder: TerminalHolder, coordinator: ()) {
    holder.show(nil, focus: false)
  }
}

/// A terminal's view. While it is locked it cannot take the keyboard, whoever asks for it, since what
/// is typed goes to the computer's shell.
final class LockableTerminalView: TerminalView {
  var isLocked = false

  override var canBecomeFirstResponder: Bool { !isLocked && super.canBecomeFirstResponder }
}

/// Holds the terminal above the keyboard and its key bar, whose top the keyboard layout guide
/// knows exactly. The terminal is a whole number of rows tall: with a part row left over,
/// SwiftTerm 1.18 draws the caret off its row.
final class TerminalHolder: UIView {
  private weak var shown: TerminalView?
  private var wantsKeyboard = false
  private var height: NSLayoutConstraint?
  private let space = KeyboardSpace()

  override init(frame: CGRect) {
    super.init(frame: frame)
    // The keyboard's guide moves without a layout of this view, and after the one a turned device
    // brings. This view ends at the guide, so it is laid out whenever the guide moves.
    space.isUserInteractionEnabled = false
    space.translatesAutoresizingMaskIntoConstraints = false
    space.onLayout = { [weak self] in self?.fitRows() }
    addSubview(space)
    let end = space.bottomAnchor.constraint(equalTo: keyboardLayoutGuide.topAnchor)
    // Gives way when the guide is above this view.
    end.priority = .defaultHigh
    NSLayoutConstraint.activate([
      space.topAnchor.constraint(equalTo: topAnchor),
      space.leadingAnchor.constraint(equalTo: leadingAnchor),
      space.widthAnchor.constraint(equalToConstant: 1),
      space.heightAnchor.constraint(greaterThanOrEqualToConstant: 0),
      end,
    ])
  }

  required init?(coder: NSCoder) { nil }

  func show(_ view: TerminalView?, focus: Bool) {
    let gained = focus && !wantsKeyboard
    wantsKeyboard = focus
    guard view !== shown else {
      if !focus, shown?.isFirstResponder == true { _ = shown?.resignFirstResponder() }
      // A restarted terminal takes typing again; one the user put the keyboard away from stays so.
      if gained, let shown { _ = shown.becomeFirstResponder() }
      return
    }
    // On a page rebuilt for a turned device the new holder has taken it before the old one lets go.
    if let shown, shown.superview === self {
      _ = shown.resignFirstResponder()
      shown.removeFromSuperview()
    }
    // It sits on the terminal's own view, which keeps it when it leaves the holder.
    height?.isActive = false
    shown = view
    height = nil
    guard let view else { return }
    view.translatesAutoresizingMaskIntoConstraints = false
    view.contentInsetAdjustmentBehavior = .never
    addSubview(view)
    let height = view.heightAnchor.constraint(equalToConstant: rowsHeight(for: view))
    self.height = height
    NSLayoutConstraint.activate([
      view.topAnchor.constraint(equalTo: topAnchor),
      view.leadingAnchor.constraint(equalTo: leadingAnchor),
      view.trailingAnchor.constraint(equalTo: trailingAnchor),
      height,
    ])
    if focus {
      // After the view is in the window, or it cannot take the keyboard. By then the page may have been
      // locked, or show another terminal.
      DispatchQueue.main.async { [weak self, weak view] in
        guard let self, let view, wantsKeyboard, shown === view else { return }
        _ = view.becomeFirstResponder()
      }
    }
  }

  override func layoutSubviews() {
    fitRows()
    super.layoutSubviews()
  }

  private func fitRows() {
    guard let shown, let height else { return }
    let rows = rowsHeight(for: shown)
    if abs(height.constant - rows) > 0.5 { height.constant = rows }
  }

  /// The space above the keyboard, less a margin the key bar's band reaches into, in whole rows.
  private func rowsHeight(for view: TerminalView) -> CGFloat {
    let boundsHeight = GeometrySafety.nonNegativeFinite(bounds.height)
    let keyboardFrame = keyboardLayoutGuide.layoutFrame
    let keyboardTop =
      GeometrySafety.isValidRect(keyboardFrame)
      ? GeometrySafety.nonNegativeFinite(keyboardFrame.minY - 10)
      : boundsHeight
    let available = max(0, min(boundsHeight, keyboardTop))
    let scale = traitCollection.displayScale
    guard let cell = view.cellSizeInPixels(source: view.getTerminal()),
      cell.height > 0, scale.isFinite, scale > 0
    else {
      return available
    }
    let row = CGFloat(cell.height) / scale
    guard row.isFinite, row > 0 else { return available }
    return floor(available / row) * row
  }
}

/// Tells when it was laid out.
private final class KeyboardSpace: UIView {
  var onLayout: (() -> Void)?

  override func layoutSubviews() {
    super.layoutSubviews()
    onLayout?()
  }
}
