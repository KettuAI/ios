import ExpoModulesCore
import UIKit

/// Lets what it holds fade away at the top and bottom, whatever lies behind it.
final class FadedView: ExpoView {
  private let fade = CAGradientLayer()
  var ends: CGFloat = 16 { didSet { setNeedsLayout() } }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    fade.colors = [UIColor.clear, .black, .black, .clear].map(\.cgColor)
    layer.mask = fade
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let share = bounds.height > 0 ? min(ends / bounds.height, 0.5) : 0
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    fade.frame = bounds
    fade.locations = [0, NSNumber(value: share), NSNumber(value: 1 - share), 1]
    CATransaction.commit()
  }
}
