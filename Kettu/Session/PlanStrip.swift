import KettuKit
import SwiftUI

extension PlanEntry {
  /// The step the plan is on: the one in progress, else the first still to do.
  var currentIndex: Int? {
    items.firstIndex { $0.status == .inProgress } ?? items.firstIndex { $0.status == .pending }
  }

  /// The step's number for "3/5": the current one, or the last once all are done.
  var stepNumber: Int { (currentIndex ?? items.count - 1) + 1 }
}

/// Opacity from 1 to 0.38 and back over 1.6 s.
struct Breathing: ViewModifier {
  let active: Bool
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  func body(content: Content) -> some View {
    if active && !reduceMotion {
      // 限制呼吸动画帧率上限为 30fps，并在 Reduce Motion 开启时静态渲染
      TimelineView(.animation(minimumInterval: 1.0 / 30.0)) { context in
        let t = context.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.6) / 1.6
        content.opacity(0.69 + 0.31 * cos(t * 2 * .pi))
      }
    } else {
      content
    }
  }
}

/// 导航栏下方居中贴合内容的原生液态玻璃计划胶囊（P1）：按步骤文字自然撑宽避免通栏大空白，
/// 轻点弹出系统原生半高 Sheet 展示完整步骤清单。
struct PlanStrip: View {
  let plan: PlanEntry
  let phase: PlanPhase
  @Binding var open: Bool

  var body: some View {
    let current = plan.currentIndex.map { plan.items[$0] } ?? plan.items.last
    Button {
      open = true
    } label: {
      HStack(spacing: 7) {
        PlanProgressRing(items: plan.items, phase: phase, size: 15)
        Text(verbatim: "\(plan.stepNumber)/\(plan.items.count)")
          .monospacedDigit()
          .foregroundStyle(Palette.ink3)
          .fixedSize()
        if let current {
          Text(verbatim: "·")
            .foregroundStyle(Palette.faint)
            .fixedSize()
          Text(current.content)
            .fontWeight(.medium)
            .foregroundStyle(Palette.ink)
            .lineLimit(1)
            .contentTransition(.opacity)
        }
        Image(icon: .chevronDown)
          .font(Typography.icon(13))
          .foregroundStyle(Palette.ink3)
          .fixedSize()
      }
      .font(.system(size: 13.5))
      .padding(.leading, 10)
      .padding(.trailing, 11)
      .frame(height: 34)
      .contentShape(Capsule())
    }
    .buttonStyle(.plain)
    .kettuGlass(in: Capsule(), interactive: true)
    .padding(.horizontal, 16)
    .animation(.easeOut(duration: 0.2), value: plan.currentIndex)
    .accessibilityLabel(
      Text("Plan, step \(plan.stepNumber) of \(plan.items.count), \(current?.content ?? "")")
    )
    .accessibilityHint("Shows the whole plan")
  }
}

/// 点击计划胶囊后唤起的系统原生半高 Sheet：采用 iOS 26 原生 Inset Grouped 列表展示全部步骤，
/// 自动定位到当前进行中步骤，无自定义外投影与遮罩冲突。
struct PlanListSheet: View {
  let plan: PlanEntry
  let phase: PlanPhase
  let close: () -> Void

  var body: some View {
    NavigationStack {
      ScrollViewReader { proxy in
        List {
          Section {
            ForEach(Array(plan.items.enumerated()), id: \.offset) { index, item in
              let current = index == plan.currentIndex
              HStack(alignment: .firstTextBaseline, spacing: 11) {
                StepMark(status: item.status, current: current, phase: phase)
                  .frame(width: 18)
                  .alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 5 }
                Text(item.content)
                  .font(.system(size: 15, weight: current ? .medium : .regular))
                  .foregroundStyle(
                    item.status == .completed ? Palette.ink3 : current ? Palette.ink : Palette.ink2
                  )
                  .lineLimit(4)
                  .frame(maxWidth: .infinity, alignment: .leading)
                  .fixedSize(horizontal: false, vertical: true)
              }
              .padding(.vertical, 3)
              .id(index)
              .accessibilityElement(children: .combine)
              .accessibilityValue(Text(stepState(item.status, current: current)))
            }
          }
        }
        .listStyle(.insetGrouped)
        .onAppear {
          if let current = plan.currentIndex {
            proxy.scrollTo(current, anchor: .center)
          }
        }
      }
      .kettuNavigationTitle(Text("Plan"), subtitle: "\(plan.stepNumber)/\(plan.items.count)")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .topBarLeading) {
          PlanProgressRing(items: plan.items, phase: phase, size: 18)
        }
        .kettuSharedBackgroundHidden()
        ToolbarItem(placement: .topBarTrailing) {
          Button("Close", image: .close, action: close)
        }
      }
    }
    .accessibilityLabel("Plan")
  }

  private func stepState(_ status: PlanItem.Status, current: Bool) -> String {
    if status == .completed { return String(localized: "Done") }
    return current ? String(localized: "Current step") : String(localized: "To do")
  }
}

private struct StepMark: View {
  let status: PlanItem.Status
  let current: Bool
  let phase: PlanPhase
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    if status == .completed {
      Image(icon: .checkCircle).font(Typography.icon(17)).foregroundStyle(Palette.ok)
    } else if current {
      let color = phase == .ended ? Palette.ink3 : Palette.control
      ZStack {
        Circle().stroke(color.opacity(0.22), lineWidth: 2.5)
        Circle().trim(from: 0, to: 0.6).stroke(color, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
          .rotationEffect(.degrees(-90))
      }
      .frame(width: 15, height: 15)
      .modifier(Breathing(active: phase == .running && !reduceMotion))
    } else {
      Circle().strokeBorder(Palette.faint, lineWidth: 1.4).frame(width: 16, height: 16)
    }
  }
}
