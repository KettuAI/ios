import SwiftUI
import UIKit

/// Keeps a row of the thread's `List` as tall as what it draws. A step opens and closes deep inside
/// its row, and the cell, which measures itself, may miss that the row became much shorter: it keeps
/// the height it had, with blank space down to the next row. This view lies behind the row's
/// content and is as tall as it, so it hears of every change, whatever made it, and has a cell that
/// is still of another height measured again.
struct RowHeightKeeper: UIViewRepresentable {
  func makeUIView(context: Context) -> KeeperView {
    let view = KeeperView()
    view.isUserInteractionEnabled = false
    view.backgroundColor = .clear
    view.isAccessibilityElement = false
    return view
  }

  func updateUIView(_ view: KeeperView, context: Context) {}

  final class KeeperView: UIView {
    /// When the cell is compared after a change: once the list's own update went through, and after
    /// what it may still animate.
    private static let waits: [Duration] = [.milliseconds(50), .milliseconds(300)]
    /// Cells are rounded to whole pixels.
    private static let tolerance: CGFloat = 1

    private var seen: CGFloat = 0
    private var checking: Task<Void, Never>?

    isolated deinit { checking?.cancel() }

    override func layoutSubviews() {
      super.layoutSubviews()
      guard abs(bounds.height - seen) > 0.5 else { return }
      seen = bounds.height
      checkSoon()
    }

    /// A row that comes back on screen may come with the height it had when it left.
    override func didMoveToWindow() {
      super.didMoveToWindow()
      checking?.cancel()
      checking = nil
      if window != nil { checkSoon() }
    }

    /// Checks running already go on, and once more when the height changed meanwhile, so a reply
    /// being written does not put them off for as long as it grows.
    private func checkSoon() {
      guard checking == nil, window != nil else { return }
      checking = Task { [weak self] in
        var height: CGFloat?
        while height != self?.seen {
          height = self?.seen
          for wait in Self.waits {
            guard (try? await Task.sleep(for: wait)) != nil else { return }
            self?.check()
          }
        }
        self?.checking = nil
      }
    }

    private func check() {
      guard window != nil, bounds.height > 0, let cell, abs(cell.bounds.height - bounds.height) > Self.tolerance
      else { return }
      // Not animated, so the rows below do not slide while the thread is read or scrolled.
      UIView.performWithoutAnimation { cell.invalidateIntrinsicContentSize() }
    }

    private var cell: UICollectionViewCell? {
      var view = superview
      while let next = view {
        if let cell = next as? UICollectionViewCell { return cell }
        view = next.superview
      }
      return nil
    }
  }
}
