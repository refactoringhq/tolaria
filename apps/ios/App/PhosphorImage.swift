import SwiftUI

/// UIKit and SwiftUI menu items need a template image to retain their icon in a native menu.
private enum PhosphorImage {
    static let cache = NSCache<NSString, UIImage>()

    // Commands and model types can also supply icon identifiers from existing vaults.
    static let aliases = [
        "archivebox": "archive",
        "arrow.clockwise": "arrow-clockwise",
        "arrow.down": "arrow-down",
        "arrow.down.circle": "arrow-circle-down",
        "arrow.left.and.right": "arrows-horizontal",
        "arrow.right.and.line.vertical.and.arrow.left": "arrows-in-line-horizontal",
        "arrow.triangle.2.circlepath": "arrows-clockwise",
        "arrow.turn.down.left": "arrow-bend-down-left",
        "arrow.up": "arrow-up",
        "arrow.up.circle": "arrow-circle-up",
        "arrow.up.forward.app": "arrow-square-out",
        "arrow.up.forward.square": "arrow-square-out",
        "arrow.up.right": "arrow-up-right",
        "arrow.uturn.backward": "arrow-u-up-left",
        "arrow.uturn.forward": "arrow-u-up-right",
        "checkmark": "check",
        "chevron.backward": "caret-left",
        "chevron.down": "caret-down",
        "chevron.forward": "caret-right",
        "chevron.left": "caret-left",
        "chevron.left.forwardslash.chevron.right": "code",
        "chevron.right": "caret-right",
        "chevron.up": "caret-up",
        "circle.dotted": "circle-dashed",
        "doc": "file",
        "doc.badge.plus": "file-plus",
        "doc.on.clipboard": "clipboard-text",
        "doc.on.doc": "copy",
        "doc.richtext": "file-text",
        "doc.text": "file-text",
        "doc.text.magnifyingglass": "file-magnifying-glass",
        "exclamationmark.triangle": "warning",
        "face.smiling": "smiley",
        "folder.badge.questionmark": "folder-dashed",
        "folder.badge.plus": "folder-plus",
        "gearshape": "gear-six",
        "icloud": "cloud",
        "info.circle": "info",
        "line.3.horizontal.decrease.circle": "funnel-simple",
        "line.3.horizontal.decrease.circle.fill": "funnel-simple",
        "link.badge.plus": "link-simple",
        "list.bullet": "list-bullets",
        "list.bullet.indent": "list-dashes",
        "magnifyingglass": "magnifying-glass",
        "minus.circle": "minus-circle",
        "number": "hash",
        "paintpalette": "palette",
        "photo": "image",
        "plus.circle": "plus-circle",
        "plus.rectangle": "plus-square",
        "point.3.connected.trianglepath.dotted": "graph",
        "rectangle.bottomthird.inset.filled": "rows",
        "rectangle.leftthird.inset.filled": "columns",
        "rectangle.rightthird.inset.filled": "columns",
        "rectangle.split.3x1": "columns",
        "rectangle.topthird.inset.filled": "rows",
        "rotate.right": "arrow-clockwise",
        "sidebar.left": "sidebar-simple",
        "slider.horizontal.3": "sliders-horizontal",
        "square.and.arrow.up": "export",
        "square.and.pencil": "note-pencil",
        "star.fill": "star",
        "star.slash": "star-half",
        "switch.2": "toggle-right",
        "tablecells": "table",
        "text.aligncenter": "text-align-center",
        "text.alignleft": "text-align-left",
        "text.alignright": "text-align-right",
        "text.justify": "text-align-justify",
        "textformat": "text-aa",
        "xmark.circle.fill": "x-circle"
    ]
}

extension UIImage {
    static func phosphor(_ name: String, size: CGFloat = 21) -> UIImage {
        phosphorGlyph(PhosphorImage.aliases[name] ?? name, size: size, filled: name == "star.fill")
    }

    static func phosphorGlyph(_ slug: String, size: CGFloat, filled: Bool) -> UIImage {
        let face = filled ? "Phosphor-Fill" : "Phosphor"
        let key = "\(face)-\(slug)-\(size)" as NSString
        if let prior = PhosphorImage.cache.object(forKey: key) { return prior }
        guard let font = UIFont(name: face, size: size) else { return UIImage() }
        let text = Phosphor.glyph(slug) as NSString
        let attributes: [NSAttributedString.Key: Any] = [.font: font]
        let extent = text.size(withAttributes: attributes)
        let origin = CGPoint(x: (size - extent.width) / 2, y: (size - extent.height) / 2)
        let image = UIGraphicsImageRenderer(size: CGSize(width: size, height: size)).image { _ in
            text.draw(at: origin, withAttributes: attributes)
        }.withRenderingMode(.alwaysTemplate)
        PhosphorImage.cache.setObject(image, forKey: key)
        return image
    }
}

extension Image {
    init(phosphor name: String, size: CGFloat = 21) {
        self.init(uiImage: .phosphor(name, size: size))
    }
}

extension Label where Title == Text, Icon == Image {
    init(_ title: String, phosphor name: String) {
        self.init { Text(title) } icon: { Image(phosphor: name) }
    }
}

extension Button where Label == SwiftUI.Label<Text, Image> {
    init(_ title: String, phosphor name: String, role: ButtonRole? = nil, action: @escaping () -> Void) {
        self.init(role: role, action: action) { SwiftUI.Label(title, phosphor: name) }
    }
}

extension Menu where Label == SwiftUI.Label<Text, Image> {
    init(_ title: String, phosphor name: String, @ViewBuilder content: () -> Content) {
        self.init(content: content) { SwiftUI.Label(title, phosphor: name) }
    }
}

struct PhosphorUnavailable: View {
    let title: String
    let icon: String
    let detail: Text?

    init(_ title: String, phosphor icon: String, description: Text? = nil) {
        self.title = title
        self.icon = icon
        self.detail = description
    }

    var body: some View {
        ContentUnavailableView {
            Label { Text(title) } icon: { Image(phosphor: icon, size: 44) }
        } description: {
            detail
        }
    }
}
