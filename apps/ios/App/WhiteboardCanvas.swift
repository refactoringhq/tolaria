import SwiftUI

struct WhiteboardCanvas: View {
    let drawing: WhiteboardDrawing

    var body: some View {
        Canvas { context, size in
            let bounds = drawing.bounds.insetBy(dx: -14, dy: -14)
            let scale = min(size.width / bounds.width, size.height / bounds.height)
            context.translateBy(x: size.width / 2, y: size.height / 2)
            context.scaleBy(x: scale, y: scale)
            context.translateBy(x: -bounds.midX, y: -bounds.midY)
            for mark in drawing.marks { draw(mark, in: context) }
        }
        .frame(height: 220)
        .allowsHitTesting(false)
        .accessibilityLabel(tr("editor.formatting.whiteboard"))
        .accessibilityIdentifier("note.board.preview")
    }

    private func draw(_ mark: WhiteboardMark, in original: GraphicsContext) {
        var context = original
        context.translateBy(x: mark.origin.x, y: mark.origin.y)
        context.rotate(by: .radians(mark.rotation))
        context.opacity = mark.opacity
        let box = CGRect(origin: .zero, size: mark.size)
        let ink = color(mark.color)
        if mark.kind == .note {
            context.fill(Path(box), with: .color(ink.opacity(0.27)))
        } else if mark.kind != .text {
            context.stroke(outline(mark.kind, box), with: .color(ink), lineWidth: 2)
        }
        let label = Text(verbatim: mark.text).font(.system(size: mark.fontSize, design: .rounded))
        let margin: CGFloat = mark.kind == .text ? 0 : 6
        context.draw(label.foregroundColor(mark.kind == .note ? .primary : ink),
                     in: box.insetBy(dx: margin, dy: margin))
    }

    private func outline(_ kind: WhiteboardMark.Kind, _ rect: CGRect) -> Path {
        if kind == .ellipse { return Path(ellipseIn: rect) }
        guard kind == .diamond else { return Path(rect) }
        return Path { path in
            path.move(to: CGPoint(x: rect.midX, y: 0))
            path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
            path.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
            path.addLine(to: CGPoint(x: 0, y: rect.midY))
            path.closeSubpath()
        }
    }

    private func color(_ name: String) -> Color {
        let colors: [String: Color] = [
            "blue": .blue, "green": .green, "red": .red, "yellow": .yellow, "orange": .orange,
            "violet": .purple, "grey": .gray, "white": .secondary
        ]
        let simple = name.replacingOccurrences(of: "light-", with: "")
        return colors[simple] ?? .primary
    }
}
