import UIKit

extension MarkdownTypography {
    @MainActor static func headingFont(_ level: Int, tablet: Bool) -> UIFont {
        let styles: [UIFont.TextStyle] = [.largeTitle, .title2, .title3, .headline, .subheadline, .footnote]
        let style = styles[min(max(level, 1), styles.count) - 1]
        if level > 2 {
            return .systemFont(ofSize: UIFont.preferredFont(forTextStyle: style).pointSize, weight: .semibold)
        }
        let size = headingSize(level: level, tablet: tablet)
        let font = UIFont.systemFont(ofSize: size, weight: level == 1 ? .bold : .semibold)
        return UIFontMetrics(forTextStyle: style).scaledFont(for: font)
    }
}

@MainActor
final class MarkdownAppearance {
    private(set) var initialized = false
    private(set) var painting = false
    private(set) var tokens: [MarkdownToken] = []
    private var activeLine: NSRange?
    private var activeMark: NSRange?
    private var source = false
    private var tablet = false
    private var accessibility = false
    private var length = 0

    func rebuild(_ view: MarkdownTextInput, source: Bool) {
        guard !painting, view.markedTextRange == nil else { return }
        self.source = source
        let traits = view.traitCollection
        tablet = traits.userInterfaceIdiom == .pad && traits.horizontalSizeClass == .regular
        accessibility = traits.preferredContentSizeCategory.isAccessibilityCategory
        length = view.textStorage.length
        tokens = MarkdownSyntax.tokens(in: view.text)
        let text = view.textStorage.string as NSString
        view.taskMarkers = source ? [] : tokens.compactMap { MarkdownTaskMarker($0, in: text) }
        // TextKit includes extra leading above the task label in the line rect.
        let font = bodyFont
        view.taskBaselineAdjustment = (bodyHeight(font) - font.lineHeight) / 2
        view.sections.refresh(view, tokens: tokens, raw: source)
        view.pictures.rebuild(in: view, syntax: tokens, raw: source)
        let top = topMargin + view.pictures.leadingSpace
        if view.textContainerInset.top != top { view.textContainerInset.top = top }
        initialized = true
        activeLine = focusedLine(view)
        activeMark = focusedMark(view)
        paint(view, range: NSRange(location: 0, length: length))
    }

    func refreshSections(_ view: MarkdownTextInput) {
        guard initialized, view.markedTextRange == nil, length == view.textStorage.length else { return }
        view.sections.refresh(view, tokens: tokens, raw: source)
    }

    func revealSelection(_ view: UITextView) {
        guard !painting, initialized, length == view.textStorage.length else { return }
        let previous = activeLine
        let priorMark = activeMark
        activeLine = focusedLine(view)
        activeMark = focusedMark(view)
        guard previous != activeLine || priorMark != activeMark else { return }
        if let previous { paint(view, range: previous) }
        if let activeLine { paint(view, range: activeLine) }
    }

    private func focusedMark(_ view: UITextView) -> NSRange? {
        guard activeLine != nil else { return nil }
        return tokens.first { token in
            guard token.kind == .math || token.kind == .highlight else { return false }
            return (token.range.location...NSMaxRange(token.range)).contains(view.selectedRange.location)
        }?.range
    }

    private func focusedLine(_ view: UITextView) -> NSRange? {
        guard view.isFirstResponder, !source, NSMaxRange(view.selectedRange) <= length else { return nil }
        return (view.text as NSString).lineRange(for: view.selectedRange)
    }

    func interactive(at index: Int) -> MarkdownToken? {
        tokens.first {
            guard $0.range.location <= index, index <= NSMaxRange($0.range) else { return false }
            return $0.target != nil
        }
    }

    private func paint(_ view: UITextView, range: NSRange) {
        painting = true
        defer { painting = false }
        let storage = view.textStorage
        let base = bodyAttributes()
        storage.beginEditing()
        storage.setAttributes(base, range: range)
        for token in tokens where NSIntersectionRange(token.range, range).length > 0 {
            apply(token, to: storage)
        }
        (view as? MarkdownTextInput)?.pictures.decorate(storage, range: range, active: activeLine)
        storage.endEditing()
        view.typingAttributes = base
    }

    private func bodyAttributes() -> [NSAttributedString.Key: Any] {
        let paragraph = NSMutableParagraphStyle()
        let font = bodyFont
        paragraph.minimumLineHeight = bodyHeight(font)
        paragraph.paragraphSpacing = source ? 0 : 4
        var attributes: [NSAttributedString.Key: Any] = [
            .font: font, .foregroundColor: UIColor.label, .paragraphStyle: paragraph
        ]
        if !source && !accessibility { attributes[.kern] = tracking(0) }
        return attributes
    }

    private func tracking(_ level: Int) -> CGFloat {
        MarkdownTypography.tracking(level: level, tablet: tablet, accessibility: accessibility)
    }

    private var bodyFont: UIFont {
        if source { return codeFont }
        let font = UIFont.systemFont(ofSize: MarkdownTypography.bodySize)
        return UIFontMetrics(forTextStyle: .body).scaledFont(for: font)
    }

    private func bodyHeight(_ font: UIFont) -> CGFloat {
        MarkdownTypography.minimumHeight(size: font.pointSize, lineHeight: font.lineHeight,
                                         tablet: tablet, source: source)
    }

    private var codeFont: UIFont {
        let size = MarkdownTypography.codeSize(source: source)
        let font = UIFont.monospacedSystemFont(ofSize: size, weight: .regular)
        return UIFontMetrics(forTextStyle: .body).scaledFont(for: font)
    }

    private func apply(_ token: MarkdownToken, to storage: NSTextStorage) {
        let range = token.range
        switch token.kind {
        case .heading(let level):
            styleHeading(level, storage: storage, range: range)
        case .spacer:
            styleSpacer(range, in: storage)
        case .task(let checked):
            styleTask(token, checked: checked, in: storage)
            return
        case .fence, .code:
            storage.removeAttribute(.kern, range: range)
            storage.addAttributes([.font: codeFont, .backgroundColor: UIColor.secondarySystemFill], range: range)
        case .marker, .quote, .rule:
            storage.addAttribute(.foregroundColor, value: UIColor.secondaryLabel, range: range)
            if token.kind == .marker && !source { styleListItem(range, in: storage) }
        default:
            applyInline(token, to: storage)
        }
        stylePunctuation(token, storage: storage)
    }

    private var topMargin: CGFloat {
        guard !source, let first = tokens.first, first.range.location == 0 else { return 14 }
        return first.kind == .heading(1) || titleSeparator != nil ? 2 : 14
    }

    // Keep the blank separator after frontmatter in the source without doubling the title margin.
    private var titleSeparator: NSRange? {
        guard tokens.count >= 2, tokens[0].kind == .spacer, tokens[0].range.location == 0,
              tokens[1].kind == .heading(1), tokens[1].range.location == NSMaxRange(tokens[0].range) else {
            return nil
        }
        return tokens[0].range
    }

    private func styleHeading(_ level: Int, storage: NSTextStorage, range: NSRange) {
        guard !source else { return }
        let font = MarkdownTypography.headingFont(level, tablet: tablet)
        storage.addAttribute(.kern, value: tracking(level), range: range)
        let paragraph = NSMutableParagraphStyle()
        let opening = range.location == 0 || range.location == titleSeparator?.length
        paragraph.paragraphSpacingBefore = opening ? 0 : 12
        paragraph.paragraphSpacing = opening ? 4 : 6
        if level == 2 { paragraph.tailIndent = -36 }
        storage.addAttributes([.font: font, .paragraphStyle: paragraph], range: range)
    }

    private func fontTraits(_ kind: MarkdownToken.Kind) -> UIFontDescriptor.SymbolicTraits {
        if kind == .boldItalic { return [.traitBold, .traitItalic] }
        return kind == .bold ? .traitBold : .traitItalic
    }

    private func applyInline(_ token: MarkdownToken, to storage: NSTextStorage) {
        var attributes: [NSAttributedString.Key: Any] = [:]
        switch token.kind {
        case .link:
            attributes[.foregroundColor] = UIColor.link
            attributes[.underlineStyle] = NSUnderlineStyle.single.rawValue
        case .bold, .italic, .boldItalic:
            let base = storage.attribute(.font, at: token.content.location, effectiveRange: nil) as? UIFont
            let trait = fontTraits(token.kind)
            if let descriptor = base?.fontDescriptor.withSymbolicTraits(trait) {
                attributes[.font] = UIFont(descriptor: descriptor, size: 0)
            }
        case .strike:
            attributes[.strikethroughStyle] = NSUnderlineStyle.single.rawValue
        case .highlight:
            attributes[.backgroundColor] = UIColor.systemYellow.withAlphaComponent(0.35)
        case .math:
            storage.removeAttribute(.kern, range: token.content)
            attributes[.font] = codeFont
            attributes[.foregroundColor] = UIColor.systemIndigo
            attributes[.backgroundColor] = UIColor.tertiarySystemFill
        default: break
        }
        storage.addAttributes(attributes, range: token.content)
    }

    private func styleSpacer(_ range: NSRange, in storage: NSTextStorage) {
        guard !source, !revealed(range) else { return }
        let paragraph = NSMutableParagraphStyle()
        let height = range == titleSeparator ? 0.5 : UIFontMetrics.default.scaledValue(for: 7)
        paragraph.minimumLineHeight = height
        paragraph.maximumLineHeight = height
        storage.addAttributes([.paragraphStyle: paragraph, .font: UIFont.systemFont(ofSize: height)], range: range)
    }

    private func styleListItem(_ range: NSRange, in storage: NSTextStorage) {
        let line = (storage.string as NSString).lineRange(for: range)
        let paragraph = NSMutableParagraphStyle()
        paragraph.minimumLineHeight = bodyHeight(bodyFont)
        paragraph.paragraphSpacing = 2
        storage.addAttribute(.paragraphStyle, value: paragraph, range: line)
    }

    private func styleTask(_ token: MarkdownToken, checked: Bool, in storage: NSTextStorage) {
        guard !source else {
            let tone = checked ? UIColor.tintColor : UIColor.secondaryLabel
            storage.addAttribute(.foregroundColor, value: tone, range: token.range)
            return
        }
        let text = storage.string as NSString
        let line = text.lineRange(for: token.range)
        let start = NSMaxRange(token.range)
        let label = NSRange(location: start, length: NSMaxRange(line) - start)
        if checked {
            storage.addAttribute(.foregroundColor, value: UIColor.secondaryLabel, range: label)
            storage.addAttribute(.strikethroughStyle, value: NSUnderlineStyle.single.rawValue, range: label)
        }
        // Keep five character advances for the button without replacing a source byte.
        let font = UIFont.monospacedSystemFont(ofSize: 10.5, weight: .regular)
        storage.removeAttribute(.kern, range: token.range)
        storage.addAttributes([.font: font, .foregroundColor: UIColor.clear], range: token.range)
        let paragraph = taskParagraph(line: line, start: start, storage: storage)
        storage.addAttribute(.paragraphStyle, value: paragraph, range: line)
    }

    private func taskParagraph(line: NSRange, start: Int, storage: NSTextStorage) -> NSParagraphStyle {
        let font = bodyFont
        let paragraph = NSMutableParagraphStyle()
        let height = bodyHeight(font)
        let padding = max(3, (MarkdownTaskMarker.rowHeight - height) / 2)
        paragraph.minimumLineHeight = height
        paragraph.paragraphSpacingBefore = padding
        paragraph.paragraphSpacing = padding
        let prefix = NSRange(location: line.location, length: start - line.location)
        let width = storage.attributedSubstring(from: prefix).size().width
        paragraph.headIndent = width + (" " as NSString).size(withAttributes: [.font: font]).width
        return paragraph
    }

    private func revealed(_ range: NSRange) -> Bool {
        activeLine.map { NSIntersectionRange(range, $0).length > 0 } ?? false
    }

    private func stylePunctuation(_ token: MarkdownToken, storage: NSTextStorage) {
        guard token.range != token.content else { return }
        let inline = token.kind == .highlight || token.kind == .math
        let visible = source || (inline ? activeMark == token.range : revealed(token.range))
        let before = token.range.location
        let end = NSMaxRange(token.content)
        let ranges = [
            NSRange(location: before, length: token.content.location - before),
            NSRange(location: end, length: NSMaxRange(token.range) - end)
        ]
        for range in ranges where range.length > 0 {
            let color = visible ? UIColor.tertiaryLabel : UIColor.clear
            storage.addAttribute(.foregroundColor, value: color, range: range)
            if !visible {
                storage.removeAttribute(.kern, range: range)
                storage.addAttribute(.font, value: UIFont.systemFont(ofSize: 0.1), range: range)
            }
        }
    }
}
