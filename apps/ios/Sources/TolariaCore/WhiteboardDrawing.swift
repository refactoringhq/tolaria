import CoreGraphics
import Foundation

/// A partial picture could hide important content. Any unsupported record falls back to the snapshot.
struct WhiteboardDrawing: Sendable {
    let marks: [WhiteboardMark]
    let bounds: CGRect

    init?(_ board: WhiteboardSnapshot) {
        let pages = board.items.filter { $0.kind == "page" }
        let shapes = board.items.filter { $0.kind == "shape" }
        guard pages.count <= 1, (1...300).contains(shapes.count) else { return nil }
        let marks = shapes.compactMap(WhiteboardMark.init)
        guard marks.count == shapes.count else { return nil }
        self.marks = marks.sorted { $0.index < $1.index }
        bounds = marks.reduce(CGRect.null) { $0.union($1.bounds) }
    }
}

struct WhiteboardMark: Sendable {
    enum Kind: String, Sendable { case text, note, rectangle, ellipse, diamond }

    let kind: Kind
    let index: String
    let text: String
    let origin: CGPoint
    let size: CGSize
    let rotation: Double
    let opacity: Double
    let color: String
    let fontSize: Double

    init?(_ item: WhiteboardRecord) {
        guard let kind = Self.supportedKind(item), let position = Self.position(item.fields) else { return nil }
        let props = item.props
        let label = item.text
        let scale = props["scale"] as? Double ?? 1
        guard label.utf8.count <= 4096, (0.01...100).contains(scale) else { return nil }
        let font = Self.font(props) * scale
        guard let size = Self.dimensions(props, kind: kind, font: font, label: label) else { return nil }
        self.kind = kind
        self.size = size
        text = label
        index = item.fields["index"] as? String ?? ""
        origin = position
        rotation = item.fields["rotation"] as? Double ?? 0
        opacity = min(1, max(0, item.fields["opacity"] as? Double ?? 1))
        color = props["color"] as? String ?? "black"
        fontSize = font
    }

    var bounds: CGRect {
        let transform = CGAffineTransform(translationX: origin.x, y: origin.y).rotated(by: rotation)
        return CGRect(origin: .zero, size: size).applying(transform)
    }

    private static func supportedKind(_ item: WhiteboardRecord) -> Kind? {
        if let parent = item.fields["parentId"] as? String, !parent.hasPrefix("page:") { return nil }
        switch item.type {
        case "text": return .text
        case "note": return .note
        case "geo": return Kind(rawValue: item.props["geo"] as? String ?? "rectangle")
        default: return nil
        }
    }

    private static func position(_ fields: BoardFields) -> CGPoint? {
        guard let left = fields["x"] as? Double, let top = fields["y"] as? Double,
              max(abs(left), abs(top)) < 10_000_000 else { return nil }
        return CGPoint(x: left, y: top)
    }

    private static func dimensions(_ props: BoardFields, kind: Kind, font: Double, label: String) -> CGSize? {
        let width = props["w"] as? Double ?? 200
        let lines = label.components(separatedBy: "\n").count
        let fallback = kind == .text ? Double(lines) * font * 1.4 : 200
        let height = props["h"] as? Double ?? fallback
        guard [width, height].allSatisfy({ (0.1...100_000).contains($0) }) else { return nil }
        return CGSize(width: width, height: height)
    }

    private static func font(_ props: BoardFields) -> Double {
        let sizes = ["s": 18.0, "m": 24, "l": 36, "xl": 44]
        return sizes[props["size"] as? String ?? "m"] ?? 24
    }
}
