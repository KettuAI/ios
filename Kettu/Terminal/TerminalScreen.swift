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

  func makeUIView(context: Context) -> TerminalHolder { TerminalHolder() }

  func updateUIView(_ holder: TerminalHolder, context: Context) {
    holder.show(session.view, focus: focus)
  }

  static func dismantleUIView(_ holder: TerminalHolder, coordinator: ()) {
    holder.show(nil, focus: false)
  }
}

/// Holds the terminal above the keyboard and its key bar. The terminal is a whole number of rows
/// tall: with a part row left over, SwiftTerm 1.18 draws the caret off its row.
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
    // The key bar has its place only now, and it can differ from the guide's.
    for name in [UIResponder.keyboardDidShowNotification, UIResponder.keyboardDidChangeFrameNotification] {
      NotificationCenter.default.addObserver(self, selector: #selector(keyboardSettled), name: name, object: nil)
    }
  }

  required init?(coder: NSCoder) { nil }

  @objc private func keyboardSettled() { fitRows() }

  func show(_ view: TerminalView?, focus: Bool) {
    let gained = focus && !wantsKeyboard
    wantsKeyboard = focus
    guard view !== shown else {
      if !focus, shown?.isFirstResponder == true { _ = shown?.resignFirstResponder() }
      // A restarted terminal takes typing again; one the user put the keyboard away from stays so.
      if gained, let shown { _ = shown.becomeFirstResponder() }
      return
    }
    if let shown {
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
      // After the view is in the window, or it cannot take the keyboard.
      DispatchQueue.main.async { _ = view.becomeFirstResponder() }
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
    var keyboardTop = boundsHeight
    if GeometrySafety.isValidRect(keyboardFrame) {
      let top = keyBarTop(of: view, near: keyboardFrame.minY) ?? keyboardFrame.minY
      keyboardTop = GeometrySafety.nonNegativeFinite(top - 10)
    }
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

  /// Where the key bar starts when it stands higher than the keyboard's guide says, as it can after
  /// another terminal had the keyboard. A bar more than its own height away is still on its way.
  private func keyBarTop(of view: TerminalView, near guideTop: CGFloat) -> CGFloat? {
    guard view.isFirstResponder, let bar = view.inputAccessoryView, let window,
      let barWindow = bar.window, barWindow.screen === window.screen
    else { return nil }
    let screen = window.screen.coordinateSpace
    let top = convert(bar.convert(bar.bounds, to: screen), from: screen).minY
    guard top.isFinite, top < guideTop, guideTop - top <= KeyBar.height else { return nil }
    return top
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
