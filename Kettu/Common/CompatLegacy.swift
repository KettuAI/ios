import KettuKit
import SwiftUI
import UIKit

// MARK: - Modern SwiftUI APIs with an iOS 17 path

extension EnvironmentValues {
  /// Whether a `Toggle` using `SoftToggleStyle` should hide its label, like `labelsVisibility` on iOS 18.
  @Entry var kettuSoftLabelsHidden = false
}

extension View {
  /// `labelsHidden()` that also tells `SoftToggleStyle` about the hidden label on iOS 17.
  @ViewBuilder
  func kettuLabelsHidden(_ hidden: Bool = true) -> some View {
    if hidden {
      labelsHidden().environment(\.kettuSoftLabelsHidden, true)
    } else {
      self
    }
  }

  /// The two-value `onGeometryChange` overload is iOS 18 only; this delivers the same old/new values on iOS 17.
  func kettuOnGeometryChange<T: Equatable & Sendable>(
    for type: T.Type,
    of transform: @escaping @Sendable (GeometryProxy) -> T,
    action: @escaping (_ oldValue: T, _ newValue: T) -> Void
  ) -> some View {
    modifier(KettuGeometryChangeLegacyModifier(transform: transform, action: action))
  }

  /// `.containerBackground(_:for: .navigation)` is iOS 18 only.
  @ViewBuilder
  func kettuNavigationContainerBackground(_ style: some ShapeStyle) -> some View {
    if #available(iOS 18.0, *) {
      containerBackground(style, for: .navigation)
    } else {
      background(style, ignoresSafeAreaEdges: .all)
    }
  }

  /// `defaultScrollAnchor(_:for:)` is iOS 18 only; iOS 17 uses one anchor for the whole scroll view.
  func kettuDefaultScrollAnchor(
    initialOffset: UnitPoint? = nil,
    alignment: UnitPoint? = nil,
    sizeChanges: UnitPoint? = nil
  ) -> some View {
    modifier(
      KettuDefaultScrollAnchorModifier(
        initialOffset: initialOffset, alignment: alignment, sizeChanges: sizeChanges))
  }
}

private struct KettuGeometryChangeLegacyModifier<T: Equatable & Sendable>: ViewModifier {
  let transform: @Sendable (GeometryProxy) -> T
  let action: (T, T) -> Void
  @State private var previous: T?

  func body(content: Content) -> some View {
    content.onGeometryChange(for: T.self) {
      transform($0)
    } action: { next in
      if let previous { action(previous, next) }
      previous = next
    }
  }
}

private struct KettuDefaultScrollAnchorModifier: ViewModifier {
  let initialOffset: UnitPoint?
  let alignment: UnitPoint?
  let sizeChanges: UnitPoint?

  @ViewBuilder
  func body(content: Content) -> some View {
    if #available(iOS 18.0, *) {
      content
        .defaultScrollAnchor(alignment, for: .alignment)
        .defaultScrollAnchor(initialOffset, for: .initialOffset)
        .defaultScrollAnchor(sizeChanges, for: .sizeChanges)
    } else {
      content.defaultScrollAnchor(initialOffset ?? alignment)
    }
  }
}

// MARK: - Row / form helpers that used iOS 18 container values

/// Iterates a view builder's children as `(index, child)` pairs on iOS 17 (`Group(subviews:)` is iOS 18).
struct KettuRowsRoot<Row: View>: _VariadicView_MultiViewRoot {
  let transform: (_ index: Int, _ child: AnyView) -> Row

  @ViewBuilder
  func body(children: _VariadicView.Children) -> some View {
    ForEach(0..<children.count, id: \.self) { index in
      transform(index, AnyView(children[index]))
    }
  }
}

extension View {
  /// iOS 17 equivalent of `Group(subviews:) { … }` for card rows separated by hairlines.
  func kettuRows<Row: View>(@ViewBuilder _ transform: @escaping (_ index: Int, _ child: AnyView) -> Row) -> some View {
    _VariadicView.Tree(KettuRowsRoot(transform: transform)) { self }
  }
}

struct FormBareMarker: ViewModifier {
  func body(content: Content) -> some View {
    if #available(iOS 18.0, *) {
      content.containerValue(\.formBare, true)
    } else {
      content
    }
  }
}

struct FormFootnoteMarker: ViewModifier {
  func body(content: Content) -> some View {
    if #available(iOS 18.0, *) {
      content.containerValue(\.formFootnote, true)
    } else {
      content
    }
  }
}

struct FormRowInsetsMarker: ViewModifier {
  let insets: EdgeInsets

  func body(content: Content) -> some View {
    if #available(iOS 18.0, *) {
      content.containerValue(\.formRowInsets, insets)
    } else {
      content.listRowInsets(insets)
    }
  }
}

struct FormRowFillMarker: ViewModifier {
  let fill: Color

  func body(content: Content) -> some View {
    if #available(iOS 18.0, *) {
      content.containerValue(\.formRowFill, fill)
    } else {
      content.listRowBackground(fill)
    }
  }
}

// MARK: - UIScrollView helpers

extension UIScrollView {
  /// `isScrollAnimating` is iOS 17.4+; track the equivalent UIKit flags earlier.
  var kettuIsScrollAnimating: Bool {
    if #available(iOS 17.4, *) { return isScrollAnimating }
    return isDecelerating || isDragging || isTracking
  }
}

// MARK: - Scroll geometry, phase and visibility

/// iOS 17 equivalent of SwiftUI's `ScrollGeometry`.
struct KettuScrollGeometry: Equatable, Sendable {
  var contentOffset: CGPoint = .zero
  var contentSize: CGSize = .zero
  var containerSize: CGSize = .zero
  var contentInsets: EdgeInsets = EdgeInsets()
  var visibleRect: CGRect = .zero
}

/// iOS 17 equivalent of SwiftUI's `ScrollPhase`.
enum KettuScrollPhase: Equatable, Sendable {
  case idle
  case tracking
  case interacting
  case decelerating
  case animating
}

extension View {
  /// iOS 17 fallback for `onScrollGeometryChange(for:of:action:)`.
  @ViewBuilder
  func kettuOnScrollGeometryChange<T: Equatable>(
    for type: T.Type,
    of transform: @escaping (KettuScrollGeometry) -> T,
    action: @escaping (_ oldValue: T, _ newValue: T) -> Void
  ) -> some View {
    if #available(iOS 18.0, *) {
      onScrollGeometryChange(for: T.self) { geometry in
        transform(
          KettuScrollGeometry(
            contentOffset: geometry.contentOffset,
            contentSize: geometry.contentSize,
            containerSize: geometry.containerSize,
            contentInsets: geometry.contentInsets,
            visibleRect: geometry.visibleRect
          ))
      } action: { oldValue, newValue in
        action(oldValue, newValue)
      }
    } else {
      background(
        KettuScrollGeometryObserverView(transform: transform, action: action)
          .allowsHitTesting(false)
          .accessibilityHidden(true)
      )
    }
  }

  /// iOS 17 fallback for `onScrollPhaseChange`.
  @ViewBuilder
  func kettuOnScrollPhaseChange(
    _ action: @escaping (_ oldPhase: KettuScrollPhase, _ newPhase: KettuScrollPhase) -> Void
  ) -> some View {
    if #available(iOS 18.0, *) {
      onScrollPhaseChange { oldPhase, newPhase in
        action(KettuScrollPhase(oldPhase), KettuScrollPhase(newPhase))
      }
    } else {
      background(
        KettuScrollPhaseObserverView(action: action)
          .allowsHitTesting(false)
          .accessibilityHidden(true)
      )
    }
  }

  /// iOS 17 fallback for `onScrollVisibilityChange(threshold:_:)`.
  @ViewBuilder
  func kettuOnScrollVisibilityChange(threshold: Double = 0.5, _ action: @escaping (Bool) -> Void) -> some View {
    if #available(iOS 18.0, *) {
      onScrollVisibilityChange(threshold: threshold, action)
    } else {
      onGeometryChange(for: Bool.self) { proxy in
        let frame = proxy.frame(in: .global)
        guard frame.width > 0, frame.height > 0 else { return false }
        let visible = frame.intersection(UIScreen.main.bounds)
        guard !visible.isNull else { return false }
        let ratio = (visible.width * visible.height) / (frame.width * frame.height)
        return ratio >= threshold
      } action: {
        action($0)
      }
    }
  }
}

@available(iOS 18.0, *)
private extension KettuScrollPhase {
  init(_ phase: ScrollPhase) {
    switch phase {
    case .idle: self = .idle
    case .tracking: self = .tracking
    case .interacting: self = .interacting
    case .decelerating: self = .decelerating
    case .animating: self = .animating
    @unknown default: self = .idle
    }
  }
}

/// Programmatic scroll control with the same shape as `ScrollPosition`, used on iOS 17.
@MainActor
final class KettuScrollController {
  weak var scrollView: UIScrollView?
  private var pending: ((UIScrollView) -> Void)?

  func attach(_ scrollView: UIScrollView?) {
    self.scrollView = scrollView
    if let scrollView, let pending {
      self.pending = nil
      pending(scrollView)
    }
  }

  func scrollTo(edge: VerticalEdge) {
    if edge == .top { scrollTo(point: .zero) }
  }

  func scrollTo(x: CGFloat) {
    perform { scrollView in
      let inset = scrollView.adjustedContentInset
      let y = scrollView.contentOffset.y
      scrollView.setContentOffset(CGPoint(x: x - inset.left, y: y), animated: false)
    }
  }

  func scrollTo(y: CGFloat) {
    perform { scrollView in
      let inset = scrollView.adjustedContentInset
      let x = scrollView.contentOffset.x
      scrollView.setContentOffset(CGPoint(x: x, y: y - inset.top), animated: false)
    }
  }

  func scrollTo(point: CGPoint) {
    perform { scrollView in
      let inset = scrollView.adjustedContentInset
      scrollView.setContentOffset(CGPoint(x: point.x - inset.left, y: point.y - inset.top), animated: false)
    }
  }

  private func perform(_ body: @escaping (UIScrollView) -> Void) {
    if let scrollView {
      body(scrollView)
    } else {
      pending = body
    }
  }
}

struct KettuScrollControllerProbe: View {
  let controller: KettuScrollController

  var body: some View {
    KettuScrollProbeHost(onResolve: { controller.attach($0) })
      .allowsHitTesting(false)
      .accessibilityHidden(true)
  }
}

extension View {
  /// Attaches `controller` to this scroll view on iOS 17.
  func kettuScrollController(_ controller: KettuScrollController) -> some View {
    background(KettuScrollControllerProbe(controller: controller))
  }
}

private struct KettuScrollGeometryObserverView<T: Equatable>: UIViewRepresentable {
  let transform: (KettuScrollGeometry) -> T
  let action: (T, T) -> Void

  func makeCoordinator() -> Coordinator { Coordinator() }

  final class Coordinator {
    var last: T?
    var transform: ((KettuScrollGeometry) -> T)?
    var action: ((T, T) -> Void)?
  }

  func makeUIView(context: Context) -> KettuScrollProbeHostView {
    let view = KettuScrollProbeHostView()
    view.observer.onGeometry = { [weak coordinator = context.coordinator] geometry in
      guard let coordinator, let transform = coordinator.transform else { return }
      let next = transform(geometry)
      if let last = coordinator.last {
        if last != next { coordinator.action?(last, next) }
      }
      coordinator.last = next
    }
    return view
  }

  func updateUIView(_ uiView: KettuScrollProbeHostView, context: Context) {
    context.coordinator.transform = transform
    context.coordinator.action = action
    uiView.observer.onGeometry = { [weak coordinator = context.coordinator] geometry in
      guard let coordinator, let transform = coordinator.transform else { return }
      let next = transform(geometry)
      if let last = coordinator.last {
        if last != next { coordinator.action?(last, next) }
      }
      coordinator.last = next
    }
    uiView.requestResolve()
  }

  static func dismantleUIView(_ uiView: KettuScrollProbeHostView, coordinator: Coordinator) {
    uiView.observer.detach()
    uiView.observer.onGeometry = nil
  }
}

private struct KettuScrollPhaseObserverView: UIViewRepresentable {
  let action: (KettuScrollPhase, KettuScrollPhase) -> Void

  func makeUIView(context: Context) -> KettuScrollProbeHostView {
    let view = KettuScrollProbeHostView()
    view.observer.onPhase = action
    return view
  }

  func updateUIView(_ uiView: KettuScrollProbeHostView, context: Context) {
    uiView.observer.onPhase = action
    uiView.requestResolve()
  }

  static func dismantleUIView(_ uiView: KettuScrollProbeHostView, coordinator: ()) {
    uiView.observer.detach()
    uiView.observer.onPhase = nil
  }
}

private struct KettuScrollProbeHost: UIViewRepresentable {
  let onResolve: (UIScrollView?) -> Void

  func makeCoordinator() -> Coordinator { Coordinator() }

  final class Coordinator {
    var resolved: UIScrollView?
  }

  func makeUIView(context: Context) -> KettuScrollProbeHostView {
    let view = KettuScrollProbeHostView()
    view.observer.onResolve = { [weak coordinator = context.coordinator] scrollView in
      coordinator?.resolved = scrollView
    }
    return view
  }

  func updateUIView(_ uiView: KettuScrollProbeHostView, context: Context) {
    let onResolve = onResolve
    uiView.observer.onResolve = { [weak coordinator = context.coordinator] scrollView in
      coordinator?.resolved = scrollView
      onResolve(scrollView)
    }
    uiView.requestResolve()
  }

  static func dismantleUIView(_ uiView: KettuScrollProbeHostView, coordinator: Coordinator) {
    uiView.observer.detach()
    uiView.observer.onResolve = nil
  }
}

final class KettuScrollProbeHostView: UIView {
  let observer = KettuScrollObserver()

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    backgroundColor = .clear
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    requestResolve()
  }

  override func didMoveToSuperview() {
    super.didMoveToSuperview()
    requestResolve()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    requestResolve()
  }

  func requestResolve() {
    observer.resolve(from: self)
  }
}

@MainActor
final class KettuScrollObserver: NSObject {
  weak var scrollView: UIScrollView?
  var onGeometry: ((KettuScrollGeometry) -> Void)?
  var onPhase: ((KettuScrollPhase, KettuScrollPhase) -> Void)?
  var onResolve: ((UIScrollView?) -> Void)?

  private var observations: [NSKeyValueObservation] = []
  private var panAttached = false
  private var phase: KettuScrollPhase = .idle
  private var dragging = false
  private var idleWork: DispatchWorkItem?
  private var lastOffset: CGPoint = .zero
  private var hasOffset = false

  func resolve(from probe: UIView) {
    guard probe.window != nil else {
      if scrollView != nil {
        detach()
        onResolve?(nil)
      }
      return
    }
    guard let found = KettuScrollObserver.findScrollView(from: probe) else { return }
    if found !== scrollView {
      attach(found)
    }
    onResolve?(found)
    if found === scrollView {
      emitGeometry()
    }
  }

  func detach() {
    idleWork?.cancel()
    idleWork = nil
    observations.forEach { $0.invalidate() }
    observations = []
    if panAttached {
      scrollView?.panGestureRecognizer.removeTarget(self, action: #selector(panChanged(_:)))
      panAttached = false
    }
    scrollView = nil
    phase = .idle
    dragging = false
  }

  private func attach(_ next: UIScrollView) {
    detach()
    scrollView = next
    let options: NSKeyValueObservingOptions = [.new]
    observations.append(
      next.observe(\.contentOffset, options: options) { [weak self] scrollView, _ in
        MainActor.assumeIsolated { self?.offsetChanged(scrollView) }
      })
    observations.append(
      next.observe(\.contentSize, options: options) { [weak self] _, _ in
        MainActor.assumeIsolated { self?.emitGeometry() }
      })
    observations.append(
      next.observe(\.adjustedContentInset, options: options) { [weak self] _, _ in
        MainActor.assumeIsolated { self?.emitGeometry() }
      })
    observations.append(
      next.observe(\.bounds, options: options) { [weak self] _, _ in
        MainActor.assumeIsolated { self?.emitGeometry() }
      })
    next.panGestureRecognizer.addTarget(self, action: #selector(panChanged(_:)))
    panAttached = true
    lastOffset = next.contentOffset
    hasOffset = true
    emitGeometry()
  }

  private func offsetChanged(_ scrollView: UIScrollView) {
    let offset = scrollView.contentOffset
    let moved = hasOffset && (abs(offset.x - lastOffset.x) > 0.01 || abs(offset.y - lastOffset.y) > 0.01)
    lastOffset = offset
    hasOffset = true
    emitGeometry()
    if dragging { return }
    if moved, phase == .idle, !scrollView.isTracking {
      setPhase(.animating)
    }
    if phase == .decelerating || phase == .animating {
      scheduleIdle()
    }
  }

  @objc private func panChanged(_ pan: UIPanGestureRecognizer) {
    switch pan.state {
    case .began, .changed:
      idleWork?.cancel()
      idleWork = nil
      dragging = true
      setPhase(.interacting)
    case .ended, .cancelled, .failed:
      dragging = false
      if scrollView?.isDecelerating == true {
        setPhase(.decelerating)
        scheduleIdle()
      } else {
        setPhase(.idle)
      }
    default:
      break
    }
  }

  private func scheduleIdle() {
    idleWork?.cancel()
    let work = DispatchWorkItem { [weak self] in
      MainActor.assumeIsolated {
        guard let self else { return }
        if let scrollView = self.scrollView, scrollView.isDragging || scrollView.isTracking || scrollView.isDecelerating
        {
          self.scheduleIdle()
          return
        }
        self.setPhase(.idle)
      }
    }
    idleWork = work
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.12, execute: work)
  }

  private func setPhase(_ next: KettuScrollPhase) {
    guard next != phase else { return }
    let old = phase
    phase = next
    onPhase?(old, next)
  }

  private func emitGeometry() {
    guard let scrollView else { return }
    let insets = scrollView.adjustedContentInset
    let geometry = KettuScrollGeometry(
      contentOffset: scrollView.contentOffset,
      contentSize: scrollView.contentSize,
      containerSize: scrollView.bounds.size,
      contentInsets: EdgeInsets(
        top: insets.top, leading: insets.left, bottom: insets.bottom, trailing: insets.right),
      visibleRect: scrollView.bounds
    )
    onGeometry?(geometry)
  }

  // MARK: Resolving the backing scroll view

  private static func findScrollView(from probe: UIView) -> UIScrollView? {
    guard let window = probe.window else { return nil }
    var current = probe.superview
    while let view = current {
      if let scrollView = view as? UIScrollView, isEligible(scrollView) { return scrollView }
      current = view.superview
    }
    let root = searchRoot(for: probe, in: window)
    let probeFrame = probe.convert(probe.bounds, to: window)
    guard probeFrame.width > 0, probeFrame.height > 0 else { return nil }
    let probeArea = max(probeFrame.width * probeFrame.height, 1)
    var best: (UIScrollView, CGFloat)?
    var stack: [UIView] = [root]
    while let view = stack.popLast() {
      if view.isHidden || view.alpha <= 0.01 { continue }
      if let scrollView = view as? UIScrollView, scrollView !== probe, scrollView.window === window,
        isEligible(scrollView)
      {
        let frame = scrollView.convert(scrollView.bounds, to: window)
        let intersection = frame.intersection(probeFrame)
        if !intersection.isNull, intersection.width > 0, intersection.height > 0 {
          let coverage = (intersection.width * intersection.height) / probeArea
          let scrollArea = max(frame.width * frame.height, 1)
          let ratio = min(scrollArea, probeArea) / max(scrollArea, probeArea)
          let score = coverage * 0.75 + ratio * 0.25
          if coverage > 0.45, best == nil || score > best!.1 {
            best = (scrollView, score)
          }
        }
      }
      stack.append(contentsOf: view.subviews)
    }
    return best?.0
  }

  private static func isEligible(_ scrollView: UIScrollView) -> Bool {
    guard !scrollView.isHidden, scrollView.alpha > 0.01 else { return false }
    guard scrollView.bounds.width > 1, scrollView.bounds.height > 1 else { return false }
    let name = String(describing: type(of: scrollView))
    if name.contains("Web") || name.contains("WK") || name.contains("Text") { return false }
    return true
  }

  private static func searchRoot(for probe: UIView, in window: UIWindow) -> UIView {
    var current = probe.superview
    while let view = current {
      if var controller = view.next as? UIViewController {
        while let page = controller.children.first(where: { $0.viewIfLoaded.map(probe.isDescendant(of:)) == true }) {
          controller = page
        }
        return controller.viewIfLoaded ?? view
      }
      current = view.superview
    }
    return window
  }
}
