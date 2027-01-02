import ExpoModulesCore
import UIKit

/// Puts what lies behind it out of focus by a share from 0 to 1, which may follow a finger. The
/// system's blur knows only on and off, so this stops its own animation between the two.
final class BlurView: ExpoView {
  private let effect = UIVisualEffectView(effect: nil)
  private var animator: UIViewPropertyAnimator?

  var amount: CGFloat = 0 { didSet { show() } }
  var dark = false { didSet { if dark != oldValue { start() } } }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    effect.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(effect)
    // The system ends every animation when the app leaves the screen.
    NotificationCenter.default.addObserver(
      self, selector: #selector(start), name: UIApplication.didBecomeActiveNotification, object: nil)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    effect.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { stop() } else { start() }
  }

  private func stop() {
    animator?.stopAnimation(true)
    animator = nil
  }

  @objc private func start() {
    stop()
    effect.effect = nil
    guard window != nil else { return }
    let style: UIBlurEffect.Style = dark ? .systemThinMaterialDark : .systemThinMaterialLight
    let animator = UIViewPropertyAnimator(duration: 1, curve: .linear) { [effect] in
      effect.effect = UIBlurEffect(style: style)
    }
    animator.pausesOnCompletion = true
    self.animator = animator
    show()
  }

  private func show() {
    effect.isHidden = amount <= 0
    animator?.fractionComplete = min(max(amount, 0), 1)
  }

  deinit { animator?.stopAnimation(true) }
}
