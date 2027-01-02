import SwiftUI
import UIKit

/// Only opaque local indices become text links. Original destinations stay in the model.
struct ReadingRichText: UIViewRepresentable {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.readerTypography) private var typography
    let parts: [ReadingInline]
    let actions: ReadingActions
    let level: Int
    let completed: Bool

    func makeCoordinator() -> Coordinator { Coordinator(owner: self) }

    func makeUIView(context: Context) -> UITextView {
        let view = UITextView()
        view.isEditable = false
        view.isSelectable = true
        view.isScrollEnabled = false
        view.adjustsFontForContentSizeCategory = true
        view.backgroundColor = .clear
        view.textContainer.lineFragmentPadding = 0
        view.textContainerInset = .zero
        view.dataDetectorTypes = []
        view.delegate = context.coordinator
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        return view
    }

    func updateUIView(_ view: UITextView, context: Context) {
        let format = ReadingFormat(parts: parts, level: level, completed: completed, editable: actions.editable,
                                   dark: scheme == .dark, size: dynamicTypeSize, typography: typography,
                                   tablet: width == .regular && UIDevice.current.userInterfaceIdiom == .pad)
        context.coordinator.refresh(view, owner: self, format: format)
    }

    func sizeThatFits(_ proposal: ProposedViewSize, uiView: UITextView, context: Context) -> CGSize? {
        guard let width = proposal.width, width > 0 else { return nil }
        return uiView.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude))
    }

    static func dismantleUIView(_ view: UITextView, coordinator: Coordinator) {
        coordinator.task?.cancel()
        view.delegate = nil
    }

    @MainActor
    final class Coordinator: NSObject, UITextViewDelegate {
        private var owner: ReadingRichText
        private var previous: ReadingFormat?
        var task: Task<Void, Never>?

        init(owner: ReadingRichText) { self.owner = owner }

        fileprivate func refresh(_ view: UITextView, owner: ReadingRichText, format: ReadingFormat) {
            self.owner = owner
            guard format != previous else { return }
            previous = format
            task?.cancel()
            view.accessibilityTraits = owner.level == 0 ? .staticText : [.header, .staticText]
            view.attributedText = format.richText(images: [:])
            view.invalidateIntrinsicContentSize()
            guard format.parts.contains(where: { $0.equation != nil }) else { return }
            task = Task { [weak view] in
                var images = [Int: UIImage]()
                for (index, item) in format.parts.enumerated() {
                    guard !Task.isCancelled else { return }
                    guard let equation = item.equation else { continue }
                    let request = PreviewRequest(kind: .inlineMath, source: equation.source, dark: format.dark)
                    if let image = await PreviewRenderer.image(for: request), !Task.isCancelled {
                        images[index] = image
                        view?.attributedText = format.richText(images: images)
                        view?.invalidateIntrinsicContentSize()
                    }
                }
            }
        }

        func textView(
            _ textView: UITextView, primaryActionFor textItem: UITextItem, defaultAction: UIAction
        ) -> UIAction? {
            let location = textItem.range.location
            guard location < textView.attributedText.length,
                  let link = textView.attributedText.attribute(.link, at: location, effectiveRange: nil),
                  let path = URL(string: String(describing: link)),
                  let index = Int(path.lastPathComponent), owner.parts.indices.contains(index) else { return nil }
            let item = owner.parts[index]
            return UIAction(title: item.label) { [weak self] _ in
                guard let self else { return }
                if let target = item.navigationTarget { owner.actions.follow(target) }
                if let equation = item.equation { owner.actions.math(equation) }
            }
        }

        func textView(
            _ textView: UITextView, menuConfigurationFor textItem: UITextItem, defaultMenu: UIMenu
        ) -> UITextItem.MenuConfiguration? {
            nil
        }
    }
}

private struct ReadingFormat: Equatable {
    let parts: [ReadingInline]
    let level: Int
    let completed: Bool
    let editable: Bool
    let dark: Bool
    let size: DynamicTypeSize
    let typography: MarkdownTypography
    let tablet: Bool

    @MainActor
    func richText(images: [Int: UIImage]) -> NSAttributedString {
        let output = NSMutableAttributedString()
        let font = baseFont
        for (index, item) in parts.enumerated() {
            let text = fragment(item, image: images[index], font: font)
            let editableMath = editable && item.equation != nil
            if item.destination != nil || editableMath {
                let range = NSRange(location: 0, length: text.length)
                text.addAttribute(.link, value: "tolaria-reader://item/\(index)", range: range)
            }
            output.append(text)
        }
        let paragraph = NSMutableParagraphStyle()
        if level == 0 {
            paragraph.minimumLineHeight = MarkdownTypography.minimumHeight(
                size: font.pointSize, lineHeight: font.lineHeight, tablet: tablet, source: false
            )
        } else {
            paragraph.lineSpacing = 3
        }
        output.addAttribute(.paragraphStyle, value: paragraph, range: NSRange(location: 0, length: output.length))
        return output
    }

    @MainActor private var baseFont: UIFont {
        level > 0 ? typography.headingFont(level, tablet: tablet) : typography.bodyFont
    }

    @MainActor private func fragment(
        _ item: ReadingInline, image: UIImage?, font: UIFont
    ) -> NSMutableAttributedString {
        if let image {
            let attachment = NSTextAttachment()
            attachment.image = image
            attachment.accessibilityLabel = item.label
            let ratio = image.size.width / max(image.size.height, 1)
            let height = min(200 / max(ratio, 0.1), font.lineHeight * 1.15)
            attachment.bounds = CGRect(x: 0, y: font.descender, width: height * ratio, height: height)
            return NSMutableAttributedString(attachment: attachment)
        }
        var values = textAttributes(item, font: font)
        if completed || item.decorations.contains(.strike) {
            values[.strikethroughStyle] = NSUnderlineStyle.single.rawValue
        }
        if item.decorations.contains(.highlight) {
            values[.backgroundColor] = UIColor.systemYellow.withAlphaComponent(0.33)
        }
        return NSMutableAttributedString(string: item.label, attributes: values)
    }

    @MainActor private func textAttributes(_ item: ReadingInline, font: UIFont) -> [NSAttributedString.Key: Any] {
        let color = completed ? UIColor.secondaryLabel : UIColor.label
        var values: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
        let tracking = MarkdownTypography.tracking(
            level: level, tablet: tablet, accessibility: size.isAccessibilitySize
        )
        if tracking != 0 { values[.kern] = tracking }
        switch item.style {
        case .bold: values[.font] = trait(.traitBold, font: font)
        case .italic: values[.font] = trait(.traitItalic, font: font)
        case .boldItalic: values[.font] = trait([.traitBold, .traitItalic], font: font)
        case .code, .math:
            values.removeValue(forKey: .kern)
            let ratio = MarkdownTypography.codeSize(source: false) / MarkdownTypography.bodySize
            values[.font] = UIFont.monospacedSystemFont(
                ofSize: font.pointSize * ratio, weight: .regular
            )
            values[.backgroundColor] = UIColor.tertiarySystemFill
        default: break
        }
        return values
    }

    @MainActor private func trait(_ flag: UIFontDescriptor.SymbolicTraits, font: UIFont) -> UIFont {
        let traits = font.fontDescriptor.symbolicTraits.union(flag)
        guard let descriptor = font.fontDescriptor.withSymbolicTraits(traits) else { return font }
        return UIFont(descriptor: descriptor, size: font.pointSize)
    }
}
