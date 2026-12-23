import SwiftUI

/// One place in the column down the left of a drawer, such as an agent or a computer: a wash behind
/// the one looked at and a blue bar at the edge of the one in use. Looking at a place changes
/// nothing but what stands beside the column.
struct RailSlot<Mark: View>: View {
  /// Under the mark, where the mark alone does not tell the places apart.
  var name: String?
  let looked: Bool
  let using: Bool
  @ViewBuilder let mark: Mark

  /// How wide the column is, without and with names.
  static func width(named: Bool) -> CGFloat { named ? 72 : 54 }

  var body: some View {
    let named = name != nil
    VStack(spacing: 3) {
      mark
      if let name {
        ViewThatFits(in: .horizontal) {
          Text(verbatim: name).lineLimit(1)
          Text(verbatim: name).lineLimit(2).multilineTextAlignment(.center)
        }
        .font(Typography.scaled(10, .medium, relativeTo: .caption2))
        .foregroundStyle(looked ? Palette.ink : Palette.ink3)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .padding(.horizontal, 1)
      }
    }
    .padding(.vertical, named ? 6 : 0)
    .frame(width: named ? 64 : 42)
    .frame(minHeight: named ? 50 : 42)
    .background {
      if looked { RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.primary.opacity(0.07)) }
    }
    .padding(.vertical, 1)
    .frame(width: Self.width(named: named))
    .overlay(alignment: .leading) {
      if using {
        UnevenRoundedRectangle(bottomTrailingRadius: 2, topTrailingRadius: 2).fill(Palette.control)
          .frame(width: 3, height: 18)
      }
    }
    .contentShape(Rectangle())
  }
}

extension View {
  /// A small dot on a corner of a mark in the column, cut out of it by a ring of the drawer's ground.
  func railDot(_ color: Color?, at corner: Alignment, x: CGFloat, y: CGFloat) -> some View {
    overlay(alignment: corner) {
      if let color {
        Circle().fill(color).frame(width: 7, height: 7)
          .background(Circle().fill(Palette.panel).frame(width: 10, height: 10))
          .offset(x: x, y: y)
      }
    }
  }
}
