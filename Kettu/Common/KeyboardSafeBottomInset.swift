import KettuKit
import Observation
import SwiftUI
import UIKit

/// Tracks docked software/hardware keyboard overlap for a specific screen container and guarantees
/// the bottom inset strictly resets to zero whenever the keyboard is dismissed, the app returns
/// from background/lock, or the screen detaches/is covered by a modal.
///
/// Pairing `.ignoresSafeArea(.keyboard, edges: .bottom)` with `KeyboardInsetAnchor` and
/// `KeyboardInsetSpacer` replaces SwiftUI's implicit keyboard safe-area avoidance on screens with
/// `List` + `.safeAreaInset(edge: .bottom)` + `PlainTextEditor`, avoiding stale keyboard gaps left
/// behind after interactive scroll dismissal or rapid streaming relayouts.
@Observable
final class KeyboardInsetObserver {
  /// Additional bottom inset in points above the container's hardware bottom safe area.
  private(set) var bottomInset: CGFloat = 0
  /// Whether a docked keyboard is currently occupying space above the bottom safe area.
  private(set) var isVisible = false

  @ObservationIgnored private var state = KeyboardInsetState()
  @ObservationIgnored private weak var anchorView: KeyboardInsetAnchorView?
  @ObservationIgnored private let bridge = NotificationBridge()
  @ObservationIgnored private var publishedInset: CGFloat = 0
  @ObservationIgnored private var publishedVisible = false
  @ObservationIgnored private var hasPendingPublish = false
  @ObservationIgnored private var pendingPublishAnimation: KeyboardInsetAnimation = .immediate
  @ObservationIgnored private var deferredReconcileTask: Task<Void, Never>?
  /// 已挂接完成回调的模态转场协调器标识，避免重复注册同一个关闭动画回调。
  @ObservationIgnored private var observedDismissCoordinatorID: ObjectIdentifier?

  init() {
    bridge.owner = self
    let center = NotificationCenter.default
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.keyboardWillShow(_:)),
      name: UIResponder.keyboardWillShowNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.keyboardDidShow(_:)),
      name: UIResponder.keyboardDidShowNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.keyboardWillChangeFrame(_:)),
      name: UIResponder.keyboardWillChangeFrameNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.keyboardDidChangeFrame(_:)),
      name: UIResponder.keyboardDidChangeFrameNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.keyboardWillHide(_:)),
      name: UIResponder.keyboardWillHideNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.keyboardDidHide(_:)),
      name: UIResponder.keyboardDidHideNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.willEnterForeground(_:)),
      name: UIApplication.willEnterForegroundNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.didBecomeActive(_:)),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.didEnterBackground(_:)),
      name: UIApplication.didEnterBackgroundNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.textDidBeginEditing(_:)),
      name: UITextView.textDidBeginEditingNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.textDidBeginEditing(_:)),
      name: UITextField.textDidBeginEditingNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.textDidEndEditing(_:)),
      name: UITextView.textDidEndEditingNotification,
      object: nil
    )
    center.addObserver(
      bridge,
      selector: #selector(NotificationBridge.textDidEndEditing(_:)),
      name: UITextField.textDidEndEditingNotification,
      object: nil
    )
  }

  isolated deinit {
    deferredReconcileTask?.cancel()
    deferredReconcileTask = nil
    NotificationCenter.default.removeObserver(bridge)
  }

  func attach(to view: KeyboardInsetAnchorView) {
    guard anchorView !== view else { return }
    // 先解绑旧锚点，防止旧视图退场时的 willMove(toWindow: nil) 误把当前状态置为未挂载。
    anchorView?.observer = nil
    anchorView = view
    view.observer = self
    if view.window != nil {
      handleWindowAttachmentChanged(attached: true, from: view)
      scheduleReconcileAfterWindowAttach()
    }
  }

  /// 供滚动空闲回调调用的轻量对账：既有未归零垫高时防残余空白，也在输入框已聚焦但垫高卡在 0 时补救。
  func reconcileIfNeeded() {
    let hasInset = state.bottomInset > 0 || state.isKeyboardVisible || publishedInset > 0 || publishedVisible
    let hasActiveResponder = anchorView?.window.map(UIResponder.hasActiveTextInputFirstResponder(in:)) ?? false
    guard hasInset || hasActiveResponder else { return }
    reconcileNow()
  }

  /// 立即根据窗口挂载、模态遮挡、当前可编辑第一响应者与实时 `UIKeyboardLayoutGuide` 对账底部垫高。
  func reconcileNow() {
    guard let view = anchorView, let window = view.window else {
      let update = state.windowAttachmentChanged(attached: false)
      apply(update)
      return
    }
    ensureWindowAttached(view: view, window: window)
    syncSceneFlags(from: window)
    let covered = Self.coveringPresentedModal(from: view) != nil
    observeModalDismissalIfNeeded(from: view)
    let hasResponder = UIResponder.hasActiveTextInputFirstResponder(in: window)
    let guideInset = additionalInset(fromGuideFrame: view.currentGuideFrame, view: view, window: window)
    let update = state.reconcile(
      guideInset: guideInset,
      hasTextInputFirstResponder: hasResponder,
      isCoveredByModal: covered,
      now: ProcessInfo.processInfo.systemUptime
    )
    apply(update)
  }

  /// 安排延迟对账；当 `retryIfStillHidden` 开启且首拍后仍未抬起时，会在转场结束后再复核一次。
  func scheduleReconcile(delayMilliseconds: Int = 180, retryIfStillHidden: Bool = false) {
    deferredReconcileTask?.cancel()
    deferredReconcileTask = Task { @MainActor [weak self] in
      if delayMilliseconds > 0 {
        try? await Task.sleep(for: .milliseconds(delayMilliseconds))
      }
      guard !Task.isCancelled, let self else { return }
      self.reconcileNow()
      guard retryIfStillHidden, !self.state.isKeyboardVisible else { return }
      try? await Task.sleep(for: .milliseconds(240))
      guard !Task.isCancelled else { return }
      self.reconcileNow()
    }
  }

  /// 系统图片/文件/相机选择器或弹窗关闭后调用，清除遮挡期残留的 guide 缓存并安排两拍兜底对账。
  func scheduleReconcileAfterModalDismiss() {
    anchorView?.invalidateReportedGuideFrame()
    reconcileNow()
    scheduleReconcile(delayMilliseconds: 150, retryIfStillHidden: true)
  }

  // MARK: Anchor Callbacks

  fileprivate func handleWindowAttachmentChanged(attached: Bool, from view: KeyboardInsetAnchorView) {
    guard anchorView === view else { return }
    if let window = view.window, attached {
      syncSceneFlags(from: window)
    }
    let update = state.windowAttachmentChanged(attached: attached)
    apply(update)
  }

  fileprivate func scheduleReconcileAfterWindowAttach() {
    DispatchQueue.main.async { [weak self] in
      self?.reconcileNow()
    }
    scheduleReconcile(delayMilliseconds: 180, retryIfStillHidden: true)
  }

  /// 处理 `UIKeyboardLayoutGuide` 实时变化；返回 true 表示已采纳该帧，false 表示因模态遮挡被暂缓
  /// （此时调用方不应更新去重缓存，以免遮挡解除后漏掉恢复事件）。
  fileprivate func handleGuideFrameChanged(_ guideFrame: KeyboardRect, from view: KeyboardInsetAnchorView) -> Bool {
    guard anchorView === view, let window = view.window else { return false }
    ensureWindowAttached(view: view, window: window)
    syncSceneFlags(from: window)
    let covered = Self.coveringPresentedModal(from: view) != nil
    observeModalDismissalIfNeeded(from: view)
    if covered != state.isCoveredByModal {
      apply(state.modalCoverageChanged(covered: covered))
    }
    if covered {
      return false
    }
    let inset = additionalInset(fromGuideFrame: guideFrame, view: view, window: window)
    let hasResponder = UIResponder.hasActiveTextInputFirstResponder(in: window)
    let update = state.guideDidUpdate(
      inset: inset,
      hasTextInputFirstResponder: hasResponder,
      now: ProcessInfo.processInfo.systemUptime
    )
    apply(update)
    return true
  }

  /// Reconciles the bottom inset whenever container bounds, window size, or hardware safe area
  /// changes (such as switching between folded/unfolded screens or vertical-bar transitions).
  fileprivate func handleContainerGeometryChanged() {
    reconcileNow()
    scheduleReconcile(delayMilliseconds: 120)
  }

  // MARK: Notification Handlers

  fileprivate func handleKeyboardWillChange(_ notification: Notification) {
    guard let view = anchorView, let window = view.window else {
      apply(state.windowAttachmentChanged(attached: false))
      return
    }
    ensureWindowAttached(view: view, window: window)
    syncSceneFlags(from: window)
    let covered = Self.coveringPresentedModal(from: view) != nil
    if covered != state.isCoveredByModal {
      apply(state.modalCoverageChanged(covered: covered))
    }
    observeModalDismissalIfNeeded(from: view)
    let animation = Self.animation(from: notification)
    let isLocal = (notification.userInfo?[UIResponder.keyboardIsLocalUserInfoKey] as? NSNumber)?.boolValue
    let inset = additionalInset(from: notification, view: view, window: window)
    let update = state.keyboardWillChange(
      inset: inset,
      animation: animation,
      isLocal: isLocal,
      now: ProcessInfo.processInfo.systemUptime
    )
    apply(update)
    if inset > 0 && !state.isKeyboardVisible {
      // 若非零键盘通知因模态退场竞态或跨进程转场被暂缓，在转场结束后自动补账
      scheduleReconcile(delayMilliseconds: 150, retryIfStillHidden: true)
    }
  }

  fileprivate func handleKeyboardDidChange(_ notification: Notification) {
    guard let view = anchorView, let window = view.window else {
      apply(state.windowAttachmentChanged(attached: false))
      return
    }
    ensureWindowAttached(view: view, window: window)
    syncSceneFlags(from: window)
    let covered = Self.coveringPresentedModal(from: view) != nil
    if covered != state.isCoveredByModal {
      apply(state.modalCoverageChanged(covered: covered))
    }
    observeModalDismissalIfNeeded(from: view)
    let isLocal = (notification.userInfo?[UIResponder.keyboardIsLocalUserInfoKey] as? NSNumber)?.boolValue
    let inset = additionalInset(from: notification, view: view, window: window)
    let update = state.keyboardDidChange(inset: inset, isLocal: isLocal)
    apply(update)
    if inset > 0 && !state.isKeyboardVisible {
      scheduleReconcile(delayMilliseconds: 150, retryIfStillHidden: true)
    }
  }

  fileprivate func handleKeyboardWillHide(_ notification: Notification) {
    let animation = Self.animation(from: notification)
    let update = state.keyboardWillHide(animation: animation, now: ProcessInfo.processInfo.systemUptime)
    apply(update)
  }

  fileprivate func handleKeyboardDidHide() {
    let update = state.keyboardDidHide()
    apply(update)
  }

  fileprivate func handleSceneForeground(active: Bool) {
    let hasResponder = anchorView?.window.map(UIResponder.hasActiveTextInputFirstResponder(in:)) ?? false
    let update = state.sceneStateChanged(
      inForeground: true,
      isActive: active,
      hasTextInputFirstResponder: hasResponder
    )
    apply(update)
    scheduleReconcile(delayMilliseconds: 180, retryIfStillHidden: true)
  }

  fileprivate func handleSceneBackground() {
    let hasResponder = anchorView?.window.map(UIResponder.hasActiveTextInputFirstResponder(in:)) ?? false
    let update = state.sceneStateChanged(
      inForeground: false,
      isActive: false,
      hasTextInputFirstResponder: hasResponder
    )
    apply(update)
  }

  fileprivate func handleTextDidBeginEditing(_ notification: Notification) {
    guard let view = anchorView, let window = view.window else { return }
    if let editedView = notification.object as? UIView, editedView.window !== window {
      return
    }
    ensureWindowAttached(view: view, window: window)
    observeModalDismissalIfNeeded(from: view)
    // 输入框重新获得焦点时补一次对账，避免模态刚退场期间丢失键盘通知导致输入框藏在键盘下方。
    scheduleReconcile(delayMilliseconds: 120, retryIfStillHidden: true)
  }

  fileprivate func handleTextDidEndEditing(_ notification: Notification) {
    guard let window = anchorView?.window else { return }
    if let editedView = notification.object as? UIView, editedView.window !== window {
      return
    }
    // Wait just past the standard 0.25s dismissal curve; if no responder remains and any stale
    // inset survived a dropped hide notification, reconciliation clears it unconditionally.
    scheduleReconcile(delayMilliseconds: 320)
  }

  // MARK: Geometry & Publishing Helpers

  /// 若当前锚点确实已在 window 内但状态机仍记录为未挂载，自动同步为已挂载。
  private func ensureWindowAttached(view: KeyboardInsetAnchorView, window: UIWindow) {
    guard anchorView === view, view.window === window, !state.isAttachedToWindow else { return }
    apply(state.windowAttachmentChanged(attached: true))
  }

  /// 若祖先控制器链上有正在转场（尤其是退场）的模态控制器，挂接其完成回调，
  /// 转场结束瞬间清除 guide 缓存并重新对账。
  private func observeModalDismissalIfNeeded(from view: UIView) {
    guard
      let coordinator = Self.presentedExternalModals(from: view)
        .compactMap(\.transitionCoordinator)
        .first
    else {
      return
    }
    let coordinatorID = ObjectIdentifier(coordinator as AnyObject)
    guard observedDismissCoordinatorID != coordinatorID else { return }
    observedDismissCoordinatorID = coordinatorID
    _ = coordinator.animate(alongsideTransition: nil) { [weak self] _ in
      DispatchQueue.main.async { [weak self] in
        guard let self else { return }
        if self.observedDismissCoordinatorID == coordinatorID {
          self.observedDismissCoordinatorID = nil
        }
        self.scheduleReconcileAfterModalDismiss()
      }
    }
  }

  private func syncSceneFlags(from window: UIWindow) {
    let activation = window.windowScene?.activationState
    let inForeground = activation == nil || activation == .foregroundActive || activation == .foregroundInactive
    let isActive = activation == nil || activation == .foregroundActive
    if inForeground != state.isSceneInForeground || isActive != state.isSceneActive {
      let hasResponder = UIResponder.hasActiveTextInputFirstResponder(in: window)
      let update = state.sceneStateChanged(
        inForeground: inForeground,
        isActive: isActive,
        hasTextInputFirstResponder: hasResponder
      )
      apply(update)
    }
  }

  private func additionalInset(
    from notification: Notification,
    view: KeyboardInsetAnchorView,
    window: UIWindow
  ) -> Double {
    guard let screenFrame = (notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
    else {
      return 0
    }
    let keyboardInWindow = window.convert(screenFrame, from: nil)
    let containerInWindow = view.convert(view.bounds, to: window)
    return KeyboardInsetState.additionalBottomInset(
      keyboardFrame: KeyboardRect(keyboardInWindow),
      containerFrame: KeyboardRect(containerInWindow),
      windowHeight: Double(window.bounds.height),
      windowBottomSafeArea: Double(window.safeAreaInsets.bottom)
    )
  }

  private func additionalInset(
    fromGuideFrame guideFrame: KeyboardRect,
    view: KeyboardInsetAnchorView,
    window: UIWindow
  ) -> Double {
    let containerInWindow = view.convert(view.bounds, to: window)
    return KeyboardInsetState.additionalBottomInset(
      guideFrame: guideFrame,
      containerFrame: KeyboardRect(containerInWindow),
      windowHeight: Double(window.bounds.height),
      windowBottomSafeArea: Double(window.safeAreaInsets.bottom)
    )
  }

  private func apply(_ update: KeyboardInsetUpdate) {
    guard
      update.changed || abs(Double(publishedInset) - update.bottomInset) >= KeyboardInsetState.epsilon
        || publishedVisible != update.isVisible
    else {
      return
    }
    schedulePublish(animation: update.animation)
  }

  /// Defers `@Observable` writes out of UIKit layout and window-transition passes to prevent
  /// re-entrant SwiftUI AttributeGraph updates while coalescing burst notifications in the same turn.
  private func schedulePublish(animation: KeyboardInsetAnimation) {
    pendingPublishAnimation = animation
    guard !hasPendingPublish else { return }
    hasPendingPublish = true
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.hasPendingPublish = false
      let requested = self.pendingPublishAnimation
      self.pendingPublishAnimation = .immediate
      self.publishState(animation: requested)
    }
  }

  private func publishState(animation: KeyboardInsetAnimation) {
    let targetInset = CGFloat(state.bottomInset)
    let targetVisible = state.isKeyboardVisible
    let insetDiffers = abs(publishedInset - targetInset) > 0.25 || (targetInset == 0 && publishedInset != 0)
    guard insetDiffers || publishedVisible != targetVisible else { return }

    publishedInset = targetInset
    publishedVisible = targetVisible

    if let swiftUIAnimation = Self.swiftUIAnimation(for: animation) {
      withAnimation(swiftUIAnimation) {
        bottomInset = targetInset
        isVisible = targetVisible
      }
    } else {
      var transaction = Transaction()
      transaction.disablesAnimations = true
      withTransaction(transaction) {
        bottomInset = targetInset
        isVisible = targetVisible
      }
    }
  }

  private static func animation(from notification: Notification) -> KeyboardInsetAnimation {
    let info = notification.userInfo
    let duration = (info?[UIResponder.keyboardAnimationDurationUserInfoKey] as? NSNumber)?.doubleValue ?? 0.25
    let curve = (info?[UIResponder.keyboardAnimationCurveUserInfoKey] as? NSNumber)?.intValue ?? 7
    return KeyboardInsetAnimation(duration: duration, curveRawValue: curve)
  }

  private static func swiftUIAnimation(for animation: KeyboardInsetAnimation) -> Animation? {
    guard animation.isAnimated else { return nil }
    if UIAccessibility.isReduceMotionEnabled {
      return .easeOut(duration: min(animation.duration, 0.15))
    }
    switch animation.curveRawValue {
    case UIView.AnimationCurve.easeInOut.rawValue:
      return .easeInOut(duration: animation.duration)
    case UIView.AnimationCurve.easeIn.rawValue:
      return .easeIn(duration: animation.duration)
    case UIView.AnimationCurve.easeOut.rawValue:
      return .easeOut(duration: animation.duration)
    case UIView.AnimationCurve.linear.rawValue:
      return .linear(duration: animation.duration)
    default:
      // UIKit posts private curve 7 for the native software keyboard slide transition.
      return .timingCurve(0.22, 1.0, 0.36, 1.0, duration: animation.duration)
    }
  }

  /// 查找当前视图祖先控制器链上所有覆盖在外的模态控制器（包含正在退场中的实例）。
  private static func presentedExternalModals(from view: UIView) -> [UIViewController] {
    var ancestors: [UIViewController] = []
    var current: UIResponder? = view.next
    while let responder = current {
      if let controller = responder as? UIViewController {
        ancestors.append(controller)
      }
      current = responder.next
    }
    var modals: [UIViewController] = []
    for controller in ancestors {
      if let presented = controller.presentedViewController,
        !ancestors.contains(where: { $0 === presented }),
        !modals.contains(where: { $0 === presented })
      {
        modals.append(presented)
      }
    }
    return modals
  }

  /// 返回当前仍在有效遮挡底层的模态控制器；正在退场（`isBeingDismissed`）的模态不视为遮挡，
  /// 避免相册/文件/相机选择器关闭过渡期间拦截底层输入框的键盘弹出通知。
  private static func coveringPresentedModal(from view: UIView) -> UIViewController? {
    presentedExternalModals(from: view).first { !$0.isBeingDismissed }
  }

  /// Selector-based `NotificationCenter` receiver isolated on `MainActor` to avoid non-Sendable
  /// `Notification` captures across Swift 6 concurrency domains.
  private final class NotificationBridge: NSObject {
    weak var owner: KeyboardInsetObserver?

    @objc func keyboardWillShow(_ notification: Notification) {
      owner?.handleKeyboardWillChange(notification)
    }

    @objc func keyboardDidShow(_ notification: Notification) {
      owner?.handleKeyboardDidChange(notification)
    }

    @objc func keyboardWillChangeFrame(_ notification: Notification) {
      owner?.handleKeyboardWillChange(notification)
    }

    @objc func keyboardDidChangeFrame(_ notification: Notification) {
      owner?.handleKeyboardDidChange(notification)
    }

    @objc func keyboardWillHide(_ notification: Notification) {
      owner?.handleKeyboardWillHide(notification)
    }

    @objc func keyboardDidHide(_ notification: Notification) {
      owner?.handleKeyboardDidHide()
    }

    @objc func willEnterForeground(_ notification: Notification) {
      owner?.handleSceneForeground(active: false)
    }

    @objc func didBecomeActive(_ notification: Notification) {
      owner?.handleSceneForeground(active: true)
    }

    @objc func didEnterBackground(_ notification: Notification) {
      owner?.handleSceneBackground()
    }

    @objc func textDidBeginEditing(_ notification: Notification) {
      owner?.handleTextDidBeginEditing(notification)
    }

    @objc func textDidEndEditing(_ notification: Notification) {
      owner?.handleTextDidEndEditing(notification)
    }
  }
}

/// Invisible full-bleed background probe that connects a SwiftUI screen to `KeyboardInsetObserver`
/// for window attachment, modal coverage, and live `UIKeyboardLayoutGuide` tracking.
struct KeyboardInsetAnchor: UIViewRepresentable {
  let observer: KeyboardInsetObserver

  func makeUIView(context: Context) -> KeyboardInsetAnchorView {
    let view = KeyboardInsetAnchorView()
    observer.attach(to: view)
    return view
  }

  func updateUIView(_ view: KeyboardInsetAnchorView, context: Context) {
    observer.attach(to: view)
  }
}

final class KeyboardInsetAnchorView: UIView {
  weak var observer: KeyboardInsetObserver?
  private let guideSpacer = UIView()
  private var lastReportedGuideFrame: KeyboardRect?
  private var lastBoundsSize: CGSize = .zero
  private var lastWindowSize: CGSize = .zero
  private var lastWindowSafeAreaBottom: CGFloat = -1

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .clear
    isUserInteractionEnabled = false
    isAccessibilityElement = false
    accessibilityElementsHidden = true

    keyboardLayoutGuide.followsUndockedKeyboard = false
    keyboardLayoutGuide.usesBottomSafeArea = false

    guideSpacer.backgroundColor = .clear
    guideSpacer.isUserInteractionEnabled = false
    guideSpacer.translatesAutoresizingMaskIntoConstraints = false
    addSubview(guideSpacer)
    NSLayoutConstraint.activate([
      guideSpacer.leadingAnchor.constraint(equalTo: leadingAnchor),
      guideSpacer.widthAnchor.constraint(equalToConstant: 1),
      guideSpacer.topAnchor.constraint(equalTo: keyboardLayoutGuide.topAnchor),
      guideSpacer.bottomAnchor.constraint(equalTo: bottomAnchor),
    ])
  }

  required init?(coder: NSCoder) { nil }

  /// Container-local layout frame of `keyboardLayoutGuide`, or an empty rect when detached.
  var currentGuideFrame: KeyboardRect {
    guard window != nil, bounds.height > 0, bounds.width > 0 else {
      return KeyboardRect(x: 0, y: 0, width: 0, height: 0)
    }
    return KeyboardRect(keyboardLayoutGuide.layoutFrame)
  }

  override func willMove(toWindow newWindow: UIWindow?) {
    super.willMove(toWindow: newWindow)
    if newWindow == nil {
      resetTrackedGeometry()
      observer?.handleWindowAttachmentChanged(attached: false, from: self)
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    let attached = window != nil
    observer?.handleWindowAttachmentChanged(attached: attached, from: self)
    if attached {
      resetTrackedGeometry()
      observer?.scheduleReconcileAfterWindowAttach()
    }
  }

  /// 清除已上报的 guide 缓存，确保模态退场或重新对账后下一次布局变化必能重新上报。
  func invalidateReportedGuideFrame() {
    lastReportedGuideFrame = nil
  }

  override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    checkGeometryChanges(reportGuideDelta: false)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    checkGeometryChanges(reportGuideDelta: true)
  }

  private func resetTrackedGeometry() {
    lastReportedGuideFrame = nil
    lastBoundsSize = .zero
    lastWindowSize = .zero
    lastWindowSafeAreaBottom = -1
  }

  private func checkGeometryChanges(reportGuideDelta: Bool) {
    guard let window, bounds.height > 0, bounds.width > 0 else { return }
    let windowSize = window.bounds.size
    let windowBottomSafeArea = window.safeAreaInsets.bottom
    let geometryChanged =
      abs(bounds.width - lastBoundsSize.width) > 0.5
      || abs(bounds.height - lastBoundsSize.height) > 0.5
      || abs(windowSize.width - lastWindowSize.width) > 0.5
      || abs(windowSize.height - lastWindowSize.height) > 0.5
      || abs(windowBottomSafeArea - lastWindowSafeAreaBottom) > 0.5

    if geometryChanged {
      lastBoundsSize = bounds.size
      lastWindowSize = windowSize
      lastWindowSafeAreaBottom = windowBottomSafeArea
      lastReportedGuideFrame = nil
      observer?.handleContainerGeometryChanged()
      return
    }

    guard reportGuideDelta else { return }
    let guideFrame = currentGuideFrame
    if Self.guideFrameChanged(lastReportedGuideFrame, guideFrame) {
      if observer?.handleGuideFrameChanged(guideFrame, from: self) == true {
        lastReportedGuideFrame = guideFrame
      }
    }
  }

  private static func guideFrameChanged(_ previous: KeyboardRect?, _ next: KeyboardRect) -> Bool {
    guard let previous else { return true }
    if previous.isEmpty && next.isEmpty { return false }
    if previous.isEmpty != next.isEmpty { return true }
    return abs(previous.x - next.x) > 0.5
      || abs(previous.y - next.y) > 0.5
      || abs(previous.width - next.width) > 0.5
      || abs(previous.height - next.height) > 0.5
  }
}

/// Reserves tracked keyboard height at the bottom of a `.safeAreaInset(edge: .bottom)` stack.
/// Kept as a dedicated child view so interactive keyboard frames never force parent screens to
/// re-evaluate their body.
struct KeyboardInsetSpacer: View {
  let observer: KeyboardInsetObserver
  var fill: Color = Palette.app

  var body: some View {
    Color.clear
      .frame(height: observer.bottomInset)
      .background(fill.ignoresSafeArea(edges: .bottom))
      .allowsHitTesting(false)
      .accessibilityHidden(true)
  }
}

/// Adds tracked keyboard bottom inset to bottom overlays (such as toasts or failure popovers)
/// without subscribing the owning screen's body when those overlays are not visible.
struct KeyboardBottomPadding: ViewModifier {
  let observer: KeyboardInsetObserver
  let base: CGFloat

  func body(content: Content) -> some View {
    content.padding(.bottom, base + observer.bottomInset)
  }
}

/// Invokes `onShow` once whenever the tracked keyboard transitions from hidden to visible, without
/// subscribing the enclosing screen body to frame-by-frame inset updates.
struct KeyboardShowFollow: View {
  let observer: KeyboardInsetObserver
  let onShow: () -> Void

  var body: some View {
    Color.clear
      .frame(width: 0, height: 0)
      .allowsHitTesting(false)
      .accessibilityHidden(true)
      .onChange(of: observer.isVisible) { wasVisible, isVisible in
        if !wasVisible && isVisible { onShow() }
      }
  }
}

private extension KeyboardRect {
  init(_ rect: CGRect) {
    self.init(
      x: Double(rect.origin.x),
      y: Double(rect.origin.y),
      width: Double(rect.size.width),
      height: Double(rect.size.height)
    )
  }
}

private enum FirstResponderProbe {
  static weak var current: UIResponder?
}

private extension UIResponder {
  /// Returns true when the current first responder inside `window` is an editable text input that
  /// can legitimately host a software or hardware keyboard.
  static func hasActiveTextInputFirstResponder(in window: UIWindow) -> Bool {
    FirstResponderProbe.current = nil
    UIApplication.shared.sendAction(
      #selector(UIResponder.kettu_reportFirstResponder(_:)),
      to: nil,
      from: nil,
      for: nil
    )
    guard let responder = FirstResponderProbe.current else { return false }
    FirstResponderProbe.current = nil

    if let view = responder as? UIView {
      guard view.window === window else { return false }
    } else if let controller = responder as? UIViewController {
      guard controller.viewIfLoaded?.window === window else { return false }
    }

    // Read-only selectable UITextView overlays (such as reply text selection) become first
    // responder for the edit menu without showing a keyboard.
    if let textView = responder as? UITextView {
      return textView.isEditable
    }
    if responder is UITextField || responder is UISearchBar {
      return true
    }
    return responder is UIKeyInput
  }

  @objc private func kettu_reportFirstResponder(_ sender: Any?) {
    FirstResponderProbe.current = self
  }
}
