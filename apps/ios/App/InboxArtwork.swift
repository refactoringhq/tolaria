import SwiftUI

/// The two paths in Tolaria's 266 × 363 drop mark. Keep the glint cut out
/// so the same artwork works on the paper and on a dark window.
struct TolariaDrop: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: 119.524, y: 5.312))
        path.addCurve(to: CGPoint(x: 145.2, y: 5.312), control1: CGPoint(x: 126.607, y: -1.771),
                      control2: CGPoint(x: 138.117, y: -1.771))
        path.addCurve(to: CGPoint(x: 265.61, y: 230.195), control1: CGPoint(x: 178.844, y: 40.727),
                      control2: CGPoint(x: 265.61, y: 147.856))
        path.addCurve(to: CGPoint(x: 132.805, y: 363), control1: CGPoint(x: 265.61, y: 303.68),
                      control2: CGPoint(x: 206.29, y: 363))
        path.addCurve(to: CGPoint(x: 0, y: 230.195), control1: CGPoint(x: 59.32, y: 363),
                      control2: CGPoint(x: 0, y: 303.68))
        path.addCurve(to: CGPoint(x: 119.524, y: 5.312), control1: CGPoint(x: 0, y: 147.856),
                      control2: CGPoint(x: 86.766, y: 40.727))
        path.closeSubpath()
        glint(in: &path)
        let matrix = CGAffineTransform(translationX: rect.minX, y: rect.minY)
            .scaledBy(x: rect.width / 266, y: rect.height / 363)
        return path.applying(matrix)
    }

    private func glint(in path: inout Path) {
        path.move(to: CGPoint(x: 59.595, y: 242.88))
        path.addCurve(to: CGPoint(x: 42.22, y: 230.195), control1: CGPoint(x: 58.162, y: 234.744),
                      control2: CGPoint(x: 50.395, y: 229.074))
        path.addCurve(to: CGPoint(x: 30.026, y: 246.935), control1: CGPoint(x: 34.044, y: 231.316),
                      control2: CGPoint(x: 28.593, y: 238.799))
        path.addCurve(to: CGPoint(x: 116.094, y: 334.485), control1: CGPoint(x: 37.685, y: 290.425),
                      control2: CGPoint(x: 72.274, y: 325.622))
        path.addCurve(to: CGPoint(x: 121.178, y: 334.641), control1: CGPoint(x: 117.821, y: 334.836),
                      control2: CGPoint(x: 119.552, y: 334.864))
        path.addCurve(to: CGPoint(x: 133.371, y: 322.934), control1: CGPoint(x: 127.269, y: 333.806),
                      control2: CGPoint(x: 132.289, y: 329.26))
        path.addCurve(to: CGPoint(x: 121.086, y: 305.401), control1: CGPoint(x: 134.756, y: 314.893),
                      control2: CGPoint(x: 129.25, y: 307.054))
        path.addCurve(to: CGPoint(x: 59.595, y: 242.88), control1: CGPoint(x: 89.777, y: 299.057),
                      control2: CGPoint(x: 65.062, y: 273.923))
        path.closeSubpath()
    }
}

struct InboxArtwork: View {
    @Environment(\.colorScheme) private var scheme

    private var border: Color { Phosphor.color(scheme == .dark ? "#4F6B99" : "#C5D9FF") }
    private var front: Color { Color(uiColor: scheme == .dark ? .secondarySystemBackground : .systemBackground) }

    var body: some View {
        let paper = RoundedRectangle(cornerRadius: 11)
        ZStack {
            paper.fill(Phosphor.color(scheme == .dark ? "#415981" : "#DDE9FF"))
                .overlay(paper.strokeBorder(border))
                .offset(x: -8)
                .rotationEffect(.degrees(-21))
            paper.fill(front)
                .overlay(paper.strokeBorder(Color.accentColor.opacity(0.05), lineWidth: 4))
                .overlay(paper.strokeBorder(border))
                .shadow(color: Phosphor.color("#16296F").opacity(0.09), radius: 6, y: 6)
            TolariaDrop().fill(Phosphor.color("#155DFF"), style: FillStyle(eoFill: true))
                .frame(width: 23, height: 31)
            PhosphorMark("sparkle", size: 23)
                .foregroundStyle(Phosphor.color(scheme == .dark ? "#FFC46B" : "#E19500"))
                .offset(x: 31, y: -35)
        }
        .frame(width: 57, height: 71)
        .rotationEffect(.degrees(7))
        .frame(width: 95, height: 85)
        .accessibilityHidden(true)
    }
}
