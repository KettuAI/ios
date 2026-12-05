import KettuKit
import SwiftUI
import UIKit

// 12 只扁平折纸动物的纯矢量绘制引擎：严格对齐桌面端 `bot-figures.ts`、`bot-figure.css` 与 `tokens.css`。
// 坐标空间为 0...100，按 `fit` 与 `at` 自动居中缩放，所有切面按主纸色与高光/暖色/墨色混色渲染。

/// 单只折纸动物的色板与纸面配色。
struct BotOrigamiPaletteColors {
  let paper: UIColor
  let light: UIColor
  let warm: UIColor
  let ink: UIColor
  let paperWhite: UIColor
  let paperWhite2: UIColor
  let spout: UIColor
  let beak: UIColor

  static func colors(for palette: BotAvatarPalette) -> BotOrigamiPaletteColors {
    let paperHex: UInt32 =
      switch palette {
      case .fox: 0xFA5615
      case .slate: 0x5D6E84
      case .sage: 0x2E9E64
      case .indigo: 0x4F5BE6
      case .amber: 0xF2A516
      case .rose: 0xE8457A
      case .cyan: 0x169CB8
      case .plum: 0x9455D0
      }
    return BotOrigamiPaletteColors(
      paper: uiColor(paperHex),
      light: uiColor(0xFFFFFF),
      warm: uiColor(0xFFF3C4),
      ink: uiColor(0x1C1B18),
      paperWhite: uiColor(0xFFFAF4),
      paperWhite2: uiColor(0xEFE5DA),
      spout: uiColor(0x8FB5FF),
      beak: uiColor(0xF5B000)
    )
  }

  func color(for tone: BotOrigamiFigure.Tone) -> Color {
    switch tone {
    case .l: Color(mix(paper, 0.66, light))
    case .m: Color(paper)
    case .ml: Color(mix(paper, 0.84, warm))
    case .md: Color(mix(paper, 0.86, ink))
    case .d: Color(mix(paper, 0.72, ink))
    case .dd: Color(mix(paper, 0.58, ink))
    case .w: Color(paperWhite)
    case .w2: Color(paperWhite2)
    case .ink: Color(ink)
    case .beak: Color(beak)
    }
  }

  func stroke(for lineKind: BotOrigamiFigure.LineKind) -> (Color, CGFloat) {
    switch lineKind {
    case .pleat: (Color(paperWhite2), 1.3)
    case .curl: (color(for: .ml), 2.6)
    case .spiral: (color(for: .ml), 4.6)
    case .spout: (Color(spout), 2.6)
    }
  }

  private static func uiColor(_ hex: UInt32) -> UIColor {
    UIColor(
      red: CGFloat((hex >> 16) & 0xFF) / 255.0,
      green: CGFloat((hex >> 8) & 0xFF) / 255.0,
      blue: CGFloat(hex & 0xFF) / 255.0,
      alpha: 1.0
    )
  }

  private func mix(_ a: UIColor, _ ratioA: CGFloat, _ b: UIColor) -> UIColor {
    var r1: CGFloat = 0, g1: CGFloat = 0, b1: CGFloat = 0, a1: CGFloat = 0
    var r2: CGFloat = 0, g2: CGFloat = 0, b2: CGFloat = 0, a2: CGFloat = 0
    a.getRed(&r1, green: &g1, blue: &b1, alpha: &a1)
    b.getRed(&r2, green: &g2, blue: &b2, alpha: &a2)
    let ratioB = 1.0 - ratioA
    return UIColor(
      red: r1 * ratioA + r2 * ratioB,
      green: g1 * ratioA + g2 * ratioB,
      blue: b1 * ratioA + b2 * ratioB,
      alpha: 1.0
    )
  }
}

/// 扁平折纸动物矢量定义。
struct BotOrigamiFigure: Sendable {
  enum Tone: Sendable { case l, ml, m, md, d, dd, w, w2, ink, beak }
  enum LineKind: Sendable { case pleat, curl, spiral, spout }

  enum Node: Sendable {
    case poly(Tone, [CGPoint])
    case line(LineKind, String)
    case drop(CGPoint, CGFloat)
    case part(name: String, pivot: CGPoint, kids: [Node])
    case eyes([CGPoint], CGFloat)
  }

  let fit: CGFloat
  let at: CGPoint
  let nodes: [Node]

  static func figure(for preset: BotAvatarPreset) -> BotOrigamiFigure {
    switch preset.resolvedAnimal {
    case .whale: whale
    case .fox: fox
    case .elephant: elephant
    case .penguin: penguin
    case .rabbit: rabbit
    case .bear: bear
    case .owl: owl
    case .lion: lion
    case .turtle: turtle
    case .snail: snail
    case .bat: bat
    case .lamb: lamb
    case .other: fox
    }
  }

  private static func p(_ tone: Tone, _ raw: String) -> Node {
    let pts: [CGPoint] = raw.split(separator: " ").compactMap { pair in
      let comps = pair.split(separator: ",")
      guard comps.count == 2, let x = Double(comps[0]), let y = Double(comps[1]) else { return nil }
      return CGPoint(x: x, y: y)
    }
    return .poly(tone, pts)
  }

  private static func line(_ kind: LineKind, _ d: String) -> Node { .line(kind, d) }
  private static func drop(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat) -> Node { .drop(CGPoint(x: x, y: y), r) }
  private static func part(_ name: String, _ x: CGFloat, _ y: CGFloat, _ kids: [Node]) -> Node {
    .part(name: name, pivot: CGPoint(x: x, y: y), kids: kids)
  }
  private static func eyes(_ pts: [(CGFloat, CGFloat)], _ r: CGFloat) -> Node {
    .eyes(pts.map { CGPoint(x: $0.0, y: $0.1) }, r)
  }

  // MARK: 12 只动物几何数据（与桌面端 bot-figures.ts 1:1 同步）

  static let whale = BotOrigamiFigure(
    fit: 0.92, at: CGPoint(x: 54, y: 58),
    nodes: [
      part(
        "spout", 70, 37,
        [
          line(.spout, "M70 35 V22 M67 35 Q63 29 59 26 M73 35 Q77 29 81 26"),
          drop(58, 24, 1.6), drop(82, 24, 1.6), drop(70, 19, 1.8),
        ]),
      part(
        "tail", 26, 56,
        [
          p(.m, "20.6,35.6 28,35.4 30,51.6 15,58.6"),
          p(.l, "11,21 24.4,26.4 20.6,35.6"),
          p(.m, "24.4,26.4 39,21.4 30.6,34"),
          p(.md, "20.6,35.6 24.4,26.4 30.6,34 28,36"),
        ]),
      p(.md, "15,58.6 54.6,37 40,72.6 30.4,78.2"),
      p(.ml, "54.6,37 79,37 89.4,47.6 89.4,59 40,72.6"),
      p(.w, "89.4,59 72.6,79.4 30.4,78.2 40,72.6"),
      line(.pleat, "M81 61.3 L73 79 M71 64.1 L61 79 M61 66.8 L50 78.8"),
      eyes([(65.4, 51.6), (83.4, 51.6)], 2.3),
    ]
  )

  static let fox = BotOrigamiFigure(
    fit: 0.94, at: CGPoint(x: 52, y: 55),
    nodes: [
      p(.md, "44,58 66,62 62,86 42,86"),
      part(
        "tail", 42, 80,
        [
          p(.w, "8,42 15,21 34,30"),
          p(.m, "8,42 34,30 42,52 52,84"),
          p(.ml, "8,42 52,84 24,84"),
          p(.md, "8,42 52,84 36,70"),
        ]),
      p(.w, "52,58 68,62 76,56 74,86 54,86"),
      p(.w2, "68,62 76,56 74,86 66,86"),
      line(.pleat, "M62 70 L58 83 M68 68 L64 84"),
      part(
        "head", 66, 62,
        [
          part("earL", 49, 40, [p(.md, "47,21 56,32 50,40"), p(.d, "47,21 50,40 41,47")]),
          part("earR", 84, 40, [p(.md, "89,21 75,32 84,40"), p(.d, "89,21 84,40 92,47")]),
          p(.ml, "40,48 56,32 68,62"),
          p(.m, "56,32 75,32 68,62"),
          p(.md, "75,32 92,48 68,62"),
          eyes([(58, 50), (78, 50)], 2.1),
        ]),
    ]
  )

  static let elephant = BotOrigamiFigure(
    fit: 0.96, at: CGPoint(x: 51, y: 52),
    nodes: [
      part(
        "earL", 36, 34,
        [
          p(.ml, "6,40 20,16 36,20 35,40"),
          p(.m, "6,40 35,40 37,56 22,62"),
          p(.md, "6,40 22,62 9,55"),
        ]),
      part(
        "earR", 64, 34,
        [
          p(.m, "94,40 80,16 64,20 65,40"),
          p(.md, "94,40 65,40 63,56 78,62"),
          p(.d, "94,40 78,62 91,55"),
        ]),
      p(.md, "33,62 50,58 49,92 30,92 27,80"),
      p(.m, "50,58 67,62 73,80 71,92 51,92"),
      p(.w, "29,86 38,92 28,92"),
      p(.w, "64,86 72,92 62,92"),
      p(.l, "36,20 50,16 52,38 38,50"),
      p(.ml, "50,16 64,20 52,38"),
      p(.md, "64,20 67,46 52,38"),
      p(.m, "38,50 52,38 67,46 60,60 44,60"),
      eyes([(44, 42), (60, 42)], 2.1),
      part(
        "trunk", 52, 56,
        [
          p(.l, "46,56 57,55 60,72 52,76"),
          p(.ml, "52,76 60,72 72,70 75,76 62,80"),
          line(.curl, "M74 73 q6 -3 5 -9 q-1 -5 -6 -3 q-3 2 0 5"),
        ]),
    ]
  )

  static let penguin = BotOrigamiFigure(
    fit: 0.94, at: CGPoint(x: 53, y: 55),
    nodes: [
      p(.md, "26,38 49,21 52,34 42,52 38,86 22,86 22,64"),
      p(.m, "49,21 70,21 81,33 52,34"),
      p(.w, "52,34 81,33 78,62 70,86 40,86 42,52"),
      p(.w2, "42,52 52,62 48,86 40,86"),
      line(.pleat, "M58 68 L53 84 M65 66 L60 84"),
      part("flipL", 30, 46, [p(.m, "10,72 26,42 36,56")]),
      part("flipR", 71, 57, [p(.m, "70,54 83,75 68,75")]),
      p(.beak, "62,40 70,40 66,44"),
      eyes([(52, 40), (78, 40)], 2.1),
    ]
  )

  static let rabbit = BotOrigamiFigure(
    fit: 0.96, at: CGPoint(x: 51, y: 52),
    nodes: [
      part("earL", 43, 40, [p(.m, "33,3 44,13 47,40 39,40"), p(.w, "35,9 42,15 44,33 40,28")]),
      part("earR", 59, 40, [p(.md, "70,3 60,13 56,40 64,40"), p(.w, "68,9 61,15 59,33 63,28")]),
      p(.m, "36,62 51,62 51,94 34,94 29,80"),
      p(.md, "51,62 66,62 73,80 68,94 51,94"),
      p(.w, "45,64 57,64 56,80 51,90 46,80"),
      p(.w, "33,88 42,94 32,94"),
      p(.w, "60,88 70,94 59,94"),
      p(.m, "41,36 61,36 51,54"),
      p(.ml, "41,36 32,50 43,62 51,54"),
      p(.md, "61,36 70,50 59,62 51,54"),
      p(.d, "43,62 51,54 59,62 51,65"),
      p(.w, "48,55 54,55 51,59"),
      eyes([(42, 49), (60, 49)], 2.1),
    ]
  )

  static let bear = BotOrigamiFigure(
    fit: 0.94, at: CGPoint(x: 52, y: 55),
    nodes: [
      p(.m, "34,58 51,62 48,92 32,92 28,70"),
      p(.md, "51,62 68,58 74,70 70,92 54,92"),
      p(.d, "40,58 62,58 51,74"),
      part(
        "legL", 26, 76,
        [
          p(.m, "12,72 28,70 32,90 20,92 12,82"),
          p(.w, "16,78 26,78 29,88 21,91 15,85"),
        ]),
      part(
        "legR", 78, 76,
        [
          p(.md, "90,72 74,70 70,90 82,92 90,82"),
          p(.w, "86,78 76,78 73,88 81,91 87,85"),
        ]),
      part(
        "head", 51, 58,
        [
          part(
            "earL", 29, 24,
            [
              p(.m, "20,17 26,11 36,12 38,22 30,29 21,27"),
              p(.w, "27,18 34,18 31,25"),
            ]),
          part(
            "earR", 73, 24,
            [
              p(.md, "82,17 76,11 66,12 64,22 72,29 81,27"),
              p(.w, "75,18 68,18 71,25"),
            ]),
          p(.ml, "36,14 66,14 51,40"),
          p(.m, "36,14 24,26 24,46 38,58 51,40"),
          p(.md, "66,14 78,26 78,46 64,58 51,40"),
          p(.w, "41,47 51,41 61,47 58,56 51,59 44,56"),
          p(.ink, "47,45 55,45 51,50"),
          eyes([(40, 38), (62, 38)], 2.1),
        ]),
    ]
  )

  static let owl = BotOrigamiFigure(
    fit: 0.94, at: CGPoint(x: 53, y: 55),
    nodes: [
      part("wingL", 30, 44, [p(.dd, "22,44 40,60 32,86"), p(.md, "22,44 32,86 10,79")]),
      p(.w, "56,45 73,57 73,80 66,86 32,86 40,60"),
      line(.pleat, "M52 66 L46 84 M60 64 L55 84 M67 64 L63 84"),
      part("wingR", 76, 46, [p(.md, "80,44 78,78 72,80 72,56")]),
      part(
        "head", 52, 46,
        [
          p(.md, "18,18 38,28 66,28 86,16 76,36 28,38"),
          p(.l, "30,38 48,36 52,46 40,52 26,46"),
          p(.l, "52,36 74,36 80,46 70,54 56,46"),
          p(.m, "26,46 40,52 40,60 22,44"),
          p(.beak, "53,45 61,45 57,52"),
          eyes([(46, 42), (68, 42)], 2.1),
        ]),
    ]
  )

  static let lion = BotOrigamiFigure(
    fit: 0.94, at: CGPoint(x: 52, y: 54),
    nodes: [
      part("tail", 24, 86, [p(.md, "16,72 21,72 26,86 22,88"), p(.m, "8,61 19,62 21,72 13,73")]),
      p(.m, "36,66 51,72 46,92 28,92 30,82"),
      p(.md, "51,72 66,66 72,82 74,92 56,92"),
      p(.ml, "44,68 58,68 51,86"),
      p(.w, "30,86 44,86 46,92 28,92"),
      p(.w, "56,86 70,86 74,92 56,92"),
      part(
        "head", 51, 66,
        [
          part(
            "mane", 51, 40,
            [
              p(.d, "30,13 51,8 51,40"),
              p(.md, "51,8 71,13 51,40"),
              p(.d, "71,13 84,28 51,40"),
              p(.md, "84,28 88,48 51,40"),
              p(.d, "88,48 78,62 51,40"),
              p(.md, "78,62 62,68 51,40"),
              p(.d, "62,68 51,72 40,68 51,40"),
              p(.md, "40,68 24,62 51,40"),
              p(.d, "24,62 14,48 51,40"),
              p(.md, "14,48 16,28 51,40"),
              p(.d, "16,28 30,13 51,40"),
            ]),
          p(.w, "26,24 36,25 27,33"),
          p(.w, "66,25 76,24 75,32"),
          p(.l, "36,26 66,26 51,46"),
          p(.l, "36,26 28,38 30,54 51,46"),
          p(.ml, "66,26 74,38 71,54 51,46"),
          p(.l, "30,54 40,62 51,64 51,46"),
          p(.ml, "71,54 62,62 51,64 51,46"),
          p(.w, "40,56 51,50 62,56 58,62 51,64 44,62"),
          p(.dd, "47,49 55,49 51,53"),
          eyes([(40, 43), (62, 43)], 2.1),
        ]),
    ]
  )

  static let turtle = BotOrigamiFigure(
    fit: 0.94, at: CGPoint(x: 52, y: 48),
    nodes: [
      part("flipBL", 24, 64, [p(.m, "8,62 22,57 26,61 14,63"), p(.md, "8,80 20,66 31,67 23,76")]),
      part("flipFL", 60, 60, [p(.md, "56,58 66,58 54,74 43,84")]),
      part("flipFR", 72, 58, [p(.d, "68,58 76,56 86,76 76,72")]),
      part(
        "head", 64, 52,
        [
          p(.m, "58,56 66,38 74,46 70,56"),
          p(.ml, "68,32 86,30 92,38 88,46 74,46 66,38"),
          p(.w, "74,46 88,46 80,51"),
          eyes([(79, 37), (88, 37)], 2.1),
        ]),
      p(.w, "20,57 62,55 56,63 30,66"),
      line(.pleat, "M36 58 L33 64 M46 57 L43 64 M55 57 L52 62"),
      p(.d, "10,50 19,36 26,48"),
      p(.m, "19,36 34,26 40,40 26,48"),
      p(.ml, "34,26 54,26 58,36 40,40"),
      p(.md, "54,26 66,30 72,40 58,36"),
      p(.m, "26,48 40,40 58,36 62,48 44,52"),
      p(.md, "58,36 72,40 68,52 62,48"),
      p(.d, "10,50 26,48 44,52 62,48 68,52 62,57 20,58"),
    ]
  )

  static let snail = BotOrigamiFigure(
    fit: 0.94, at: CGPoint(x: 52, y: 51),
    nodes: [
      part(
        "neck", 66, 80,
        [
          p(.ml, "60,52 74,34 80,44 70,80 56,80"),
          p(.w, "80,44 86,44 76,82 68,82"),
          p(.ml, "74,32 88,30 92,34 92,42 78,42"),
          eyes([(80, 36), (89, 36)], 1.9),
        ]),
      p(.m, "40,78 76,78 74,82 40,82"),
      part(
        "shell", 35, 53,
        [
          p(.md, "8,46 28,24 52,24 62,36 62,66 50,82 22,82 8,66"),
          p(.d, "8,66 22,82 50,82 35,53"),
          line(.spiral, "M20 70 L20 50 L32 38 L50 38 L56 50 L52 66 L38 70 L30 62 L32 52 L42 48 L46 56 L40 60"),
        ]),
    ]
  )

  static let bat = BotOrigamiFigure(
    fit: 0.96, at: CGPoint(x: 50, y: 50),
    nodes: [
      part(
        "wingL", 44, 48,
        [
          p(.ml, "4,42 29,29 14,50"),
          p(.d, "29,29 20,67 14,50"),
          p(.m, "29,29 44,48 34,60 20,67"),
          p(.md, "44,48 53,80 34,60"),
        ]),
      part(
        "wingR", 56, 48,
        [
          p(.m, "96,42 71,29 86,50"),
          p(.dd, "71,29 80,67 86,50"),
          p(.md, "71,29 56,48 66,60 80,67"),
          p(.d, "56,48 47,80 66,60"),
        ]),
      p(.w, "46,51 62,51 53,80"),
      p(.w2, "53,51 62,51 53,80"),
      part("earL", 44, 34, [p(.m, "41,24 48,33 40,40")]),
      part("earR", 62, 34, [p(.md, "66,23 67,40 58,33")]),
      p(.l, "39,40 46,33 60,33 67,40 66,51 40,51"),
      eyes([(47, 43), (60, 43)], 1.9),
    ]
  )

  static let lamb = BotOrigamiFigure(
    fit: 0.94, at: CGPoint(x: 52, y: 53),
    nodes: [
      part("legL", 35, 78, [p(.md, "30,77 40,78 40,92 32,92")]),
      part("legM", 49, 82, [p(.m, "44,82 54,82 52,92 45,92")]),
      part("legR", 70, 78, [p(.md, "64,78 76,78 72,92 66,92")]),
      part(
        "wool", 53, 68,
        [
          p(.w, "22,56 28,50 38,56 62,56 74,50 84,56 86,68 74,78 60,80 40,80 24,76 20,66"),
          p(.w2, "62,56 74,50 84,56 86,68 74,78 60,80 66,66"),
          p(.w2, "24,76 20,66 32,68 40,80"),
        ]),
      part(
        "earL", 31, 42,
        [
          p(.m, "12,41 21,34 31,38 30,45 18,47"),
          p(.dd, "24,40 31,38 30,45 19,47"),
        ]),
      part(
        "earR", 69, 42,
        [
          p(.md, "88,41 79,34 69,38 70,45 82,47"),
          p(.dd, "76,40 69,38 70,45 81,47"),
        ]),
      p(.w, "24,26 30,16 52,12 66,15 74,26 72,36 62,40 40,40 24,36"),
      p(.w2, "52,12 66,15 74,26 72,36 62,40 54,28"),
      p(.m, "32,38 46,40 50,62 38,58 34,50"),
      p(.md, "46,40 56,40 68,38 66,52 62,58 50,62"),
      p(.w, "46,53 54,53 50,57"),
      eyes([(40, 45), (59, 45)], 2.1),
    ]
  )
}

/// 折纸动物眼睛表现态。
enum BotOrigamiEyeStyle {
  case normal
  case focused
  case alert
  case sleeping
  case happy
}

/// 渲染一只完整的扁平折纸动物矢量视图。
struct BotOrigamiFigureView: View {
  let preset: BotAvatarPreset
  let palette: BotAvatarPalette
  var status: BotStatus? = nil
  var unread: Bool = false

  private var eyeStyle: BotOrigamiEyeStyle {
    switch status {
    case .paused: .sleeping
    case .running: .focused
    case .needsYou: .alert
    case .idle, nil: unread ? .happy : .normal
    }
  }

  private var showSpout: Bool {
    status == .running || status == .needsYou || unread
  }

  var body: some View {
    let figure = BotOrigamiFigure.figure(for: preset)
    let colors = BotOrigamiPaletteColors.colors(for: palette)
    let paused = status == .paused
    Canvas { context, size in
      let scale = min(size.width, size.height) * figure.fit / 100.0
      let tx = size.width * 0.5 - figure.at.x * scale
      let ty = size.height * 0.5 - figure.at.y * scale
      context.translateBy(x: tx, y: ty)
      context.scaleBy(x: scale, y: scale)
      if paused { context.opacity = 0.62 }
      for node in figure.nodes {
        draw(node, in: &context, colors: colors)
      }
    }
    .allowsHitTesting(false)
  }

  private func draw(_ node: BotOrigamiFigure.Node, in context: inout GraphicsContext, colors: BotOrigamiPaletteColors) {
    switch node {
    case .poly(let tone, let pts):
      guard pts.count >= 2 else { return }
      var path = Path()
      path.move(to: pts[0])
      for pt in pts.dropFirst() { path.addLine(to: pt) }
      path.closeSubpath()
      let c = colors.color(for: tone)
      context.fill(path, with: .color(c))
      // 同色 0.5px 描边消除相邻折纸切面之间的抗锯齿细缝
      context.stroke(path, with: .color(c), style: StrokeStyle(lineWidth: 0.55, lineJoin: .round))

    case .line(let kind, let d):
      let path = Self.parseSvgPath(d)
      let (color, width) = colors.stroke(for: kind)
      context.stroke(
        path, with: .color(color),
        style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))

    case .drop(let pt, let r):
      let rect = CGRect(x: pt.x - r, y: pt.y - r, width: r * 2, height: r * 2)
      context.fill(Path(ellipseIn: rect), with: .color(Color(colors.spout)))

    case .part(let name, _, let kids):
      if name == "spout" && !showSpout { return }
      for kid in kids { draw(kid, in: &context, colors: colors) }

    case .eyes(let pts, let r):
      let ink = Color(colors.ink)
      for pt in pts {
        switch eyeStyle {
        case .sleeping:
          var arc = Path()
          arc.move(to: CGPoint(x: pt.x - r * 1.1, y: pt.y))
          arc.addQuadCurve(
            to: CGPoint(x: pt.x + r * 1.1, y: pt.y),
            control: CGPoint(x: pt.x, y: pt.y + r * 0.9))
          context.stroke(arc, with: .color(ink), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
        case .happy:
          var arc = Path()
          arc.move(to: CGPoint(x: pt.x - r * 1.15, y: pt.y + r * 0.25))
          arc.addQuadCurve(
            to: CGPoint(x: pt.x + r * 1.15, y: pt.y + r * 0.25),
            control: CGPoint(x: pt.x, y: pt.y - r * 1.05))
          context.stroke(arc, with: .color(ink), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
        case .focused:
          let rect = CGRect(x: pt.x - r, y: pt.y - r * 0.72, width: r * 2, height: r * 1.44)
          context.fill(Path(ellipseIn: rect), with: .color(ink))
        case .alert:
          let big = r * 1.24
          let rect = CGRect(x: pt.x - big, y: pt.y - big, width: big * 2, height: big * 2)
          context.fill(Path(ellipseIn: rect), with: .color(ink))
        case .normal:
          let rect = CGRect(x: pt.x - r, y: pt.y - r, width: r * 2, height: r * 2)
          context.fill(Path(ellipseIn: rect), with: .color(ink))
        }
      }
    }
  }

  /// 极简 SVG 路径解析器，支持 12 只折纸动物用到的 `M/L/V/Q/q` 指令。
  private static func parseSvgPath(_ d: String) -> Path {
    var path = Path()
    let tokens = tokenize(d)
    var idx = 0
    var cur = CGPoint.zero
    var cmd: Character = "M"

    func nextNum() -> CGFloat? {
      guard idx < tokens.count, let v = Double(tokens[idx]) else { return nil }
      idx += 1
      return CGFloat(v)
    }

    while idx < tokens.count {
      let tok = tokens[idx]
      if tok.count == 1, let ch = tok.first, ch.isLetter {
        cmd = ch
        idx += 1
        continue
      }
      switch cmd {
      case "M":
        guard let x = nextNum(), let y = nextNum() else { break }
        cur = CGPoint(x: x, y: y)
        path.move(to: cur)
        cmd = "L"
      case "L":
        guard let x = nextNum(), let y = nextNum() else { break }
        cur = CGPoint(x: x, y: y)
        path.addLine(to: cur)
      case "V":
        guard let y = nextNum() else { break }
        cur = CGPoint(x: cur.x, y: y)
        path.addLine(to: cur)
      case "Q":
        guard let cx = nextNum(), let cy = nextNum(), let x = nextNum(), let y = nextNum() else { break }
        cur = CGPoint(x: x, y: y)
        path.addQuadCurve(to: cur, control: CGPoint(x: cx, y: cy))
      case "q":
        guard let dcx = nextNum(), let dcy = nextNum(), let dx = nextNum(), let dy = nextNum() else { break }
        let ctrl = CGPoint(x: cur.x + dcx, y: cur.y + dcy)
        cur = CGPoint(x: cur.x + dx, y: cur.y + dy)
        path.addQuadCurve(to: cur, control: ctrl)
      default:
        idx += 1
      }
    }
    return path
  }

  private static func tokenize(_ d: String) -> [String] {
    var out: [String] = []
    var buf = ""
    func flush() {
      if !buf.isEmpty {
        out.append(buf)
        buf = ""
      }
    }
    for ch in d {
      if ch.isLetter {
        flush()
        out.append(String(ch))
      } else if ch == " " || ch == "," || ch == "\t" || ch == "\n" {
        flush()
      } else if ch == "-" && !buf.isEmpty {
        flush()
        buf.append(ch)
      } else {
        buf.append(ch)
      }
    }
    flush()
    return out
  }
}

extension BotAvatarPreset {
  /// 12 只折纸动物的中文/英文展示名称。
  var displayLabel: String {
    switch resolvedAnimal {
    case .whale: String(localized: "Whale")
    case .fox: String(localized: "Fox")
    case .elephant: String(localized: "Elephant")
    case .penguin: String(localized: "Penguin")
    case .rabbit: String(localized: "Rabbit")
    case .bear: String(localized: "Bear")
    case .owl: String(localized: "Owl")
    case .lion: String(localized: "Lion")
    case .turtle: String(localized: "Turtle")
    case .snail: String(localized: "Snail")
    case .bat: String(localized: "Bat")
    case .lamb: String(localized: "Lamb")
    case .other: String(localized: "Fox")
    }
  }
}
