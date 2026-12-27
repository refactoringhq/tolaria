import UIKit

@MainActor
final class EditorPictures {
    private var source: EditorPictureSource?
    private var inventory: Set<String> = []
    private var rows: [EditorPictureRow] = []
    private var buttons: [Int: EditorPictureButton] = [:]
    private let space = EditorPictureRow.height + 2 * EditorPictureRow.gap
    var needsLayout: Bool { !rows.isEmpty || !buttons.isEmpty }

    func update(_ next: EditorPictureSource?) -> Bool {
        guard source?.revision != next?.revision || source?.session != next?.session ||
                source?.root != next?.root || source?.path != next?.path else { return false }
        discard()
        source = next
        inventory = Set(next?.assets ?? [])
        return true
    }

    func discard() {
        buttons.values.forEach { $0.discard() }
        buttons.removeAll()
    }

    func rebuild(in view: MarkdownTextInput, syntax: [MarkdownToken], raw: Bool) {
        if let source, !raw {
            rows = EditorPictureRow.resolve(view.text, syntax: syntax, path: source.path, assets: inventory)
        } else {
            rows.removeAll()
        }
        let top = 14 + (rows.first?.range.location == 0 ? space : 0)
        if view.textContainerInset.top != top { view.textContainerInset.top = top }
        if rows.isEmpty { discard() }
        view.setNeedsLayout()
    }

    func decorate(_ storage: NSTextStorage, range: NSRange, active: NSRange?) {
        for row in rows where NSIntersectionRange(row.range, range).length > 0 {
            reserveSpace(for: row, in: storage)
            if let active, NSIntersectionRange(row.range, active).length > 0 { continue }
            for picture in row.pictures { styleCaption(for: picture, in: storage) }
        }
    }

    private func reserveSpace(for row: EditorPictureRow, in storage: NSTextStorage) {
        guard row.range.location > 0 else { return }
        let style = storage.attribute(.paragraphStyle, at: row.range.location, effectiveRange: nil)
        let copy = (style as? NSParagraphStyle)?.mutableCopy() as? NSMutableParagraphStyle
        let paragraph = copy ?? NSMutableParagraphStyle()
        paragraph.paragraphSpacingBefore = space
        storage.addAttribute(.paragraphStyle, value: paragraph, range: row.range)
    }

    private func styleCaption(for picture: EditorPictureRow.Picture, in storage: NSTextStorage) {
        let tiny = UIFont.systemFont(ofSize: 0.1)
        let muted: [NSAttributedString.Key: Any] = [
            .font: tiny, .foregroundColor: UIColor.clear, .underlineStyle: 0
        ]
        storage.addAttributes(muted, range: picture.range)
        let caption: [NSAttributedString.Key: Any] = [
            .font: UIFont.preferredFont(forTextStyle: .footnote), .foregroundColor: UIColor.secondaryLabel
        ]
        storage.addAttributes(caption, range: picture.caption)
    }

    func layout(in view: MarkdownTextInput, visible: ClosedRange<Int>) {
        guard let source else { return }
        var placed: [Int: EditorPictureButton] = [:]
        for row in rows where visible.contains(row.range.location) {
            guard !view.sections.contains(row.range.location), let area = region(for: row, in: view),
                  area.intersects(view.bounds) else { continue }
            place(row, within: area, in: view, source: source, placed: &placed)
        }
        discard()
        buttons = placed
    }

    private func place(
        _ row: EditorPictureRow, within area: CGRect, in view: MarkdownTextInput,
        source: EditorPictureSource, placed: inout [Int: EditorPictureButton]
    ) {
        for (picture, frame) in zip(row.pictures, row.frames(in: area)) {
            let item = button(for: picture, source: source, in: view, size: frame.size)
            if item.frame != frame { item.frame = frame }
            item.isUserInteractionEnabled = view.isEditable && view.markedTextRange == nil
            placed[picture.index] = item
        }
    }

    private func region(for row: EditorPictureRow, in view: MarkdownTextInput) -> CGRect? {
        let inset = view.textContainerInset
        guard let anchor = view.position(from: view.beginningOfDocument, offset: row.range.location) else {
            return nil
        }
        let caret = view.caretRect(for: anchor)
        let top = caret.minY - EditorPictureRow.gap - EditorPictureRow.height
        guard top >= 0 else { return nil }
        return CGRect(x: inset.left, y: top, width: view.bounds.width - inset.left - inset.right,
                      height: EditorPictureRow.height)
    }

    private func button(
        for picture: EditorPictureRow.Picture, source: EditorPictureSource, in view: UITextView, size: CGSize
    ) -> EditorPictureButton {
        let pixels = EditorPictureRow.pixels(for: size, scale: view.traitCollection.displayScale)
        if let existing = buttons.removeValue(forKey: picture.index) {
            if existing.matches(picture, pixels: pixels) { return existing }
            existing.discard()
        }
        let result = EditorPictureButton(picture, source: source, pixels: pixels)
        view.addSubview(result)
        return result
    }
}
