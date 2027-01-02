import UIKit

extension MarkdownTypography {
    @MainActor var bodyFont: UIFont {
        let size = CGFloat(pointSize)
        var font = UIFont.systemFont(ofSize: size)
        if family == .serif, let serif = font.fontDescriptor.withDesign(.serif) {
            font = UIFont(descriptor: serif, size: size)
        }
        return UIFontMetrics(forTextStyle: .body).scaledFont(for: font)
    }

    @MainActor func headingFont(_ level: Int, tablet: Bool) -> UIFont {
        let styles: [UIFont.TextStyle] = [.largeTitle, .title2, .title3, .headline, .subheadline, .footnote]
        let style = styles[min(max(level, 1), styles.count) - 1]
        if level > 2 {
            let size = UIFont.preferredFont(forTextStyle: style).pointSize
            return .systemFont(ofSize: scaled(size), weight: .semibold)
        }
        let size = self.size(for: .heading(level, tablet: tablet))
        let font = UIFont(name: "InterTight-Bold", size: size)
            ?? UIFont.systemFont(ofSize: size, weight: level == 1 ? .bold : .semibold)
        return UIFontMetrics(forTextStyle: style).scaledFont(for: font)
    }
}

@MainActor
final class MarkdownAppearance {
    var typography = MarkdownTypography()
    private(set) var initialized = false
    private(set) var painting = false
    private var syntax = EditorSyntax()
    var tokens: [MarkdownToken] { syntax.tokens }
    private var activeLine: NSRange?
    private var lastCaret = 0
    private var source = false
    private var tablet = false
    private var accessibility = false
    private var length = 0

    func rebuild(_ view: MarkdownTextInput, source: Bool, edit: NSRange? = nil) {
        guard !painting, view.markedTextRange == nil else { return }
        self.source = source
        let traits = view.traitCollection
        tablet = traits.userInterfaceIdiom == .pad && traits.horizontalSizeClass == .regular
        accessibility = traits.preferredContentSizeCategory.isAccessibilityCategory
        let changed = updateSyntax(view, edit: edit)
        let previous = changed.map { _ in previews(in: view) }
        length = view.textStorage.length
        let text = view.textStorage.string as NSString
        let font = bodyFont
        view.decorations.update(source ? [] : tokens, in: text, fontSize: font.pointSize)
        view.taskMarkers = source ? [] : tokens.compactMap { MarkdownTaskMarker($0, in: text) }
        // TextKit includes extra leading above the task label in the line rect.
        view.taskBaselineAdjustment = (bodyHeight(font) - font.lineHeight) / 2
        view.formulas.rebuild(view, tokens: tokens, raw: source) { [weak self, weak view] span in
            guard let self, let view, !self.painting, !self.source, view.markedTextRange == nil,
                  self.length == view.textStorage.length, NSMaxRange(span) <= self.length else { return }
            self.paint(view, range: (view.textStorage.string as NSString).lineRange(for: span))
        }
        view.sections.refresh(view, tokens: tokens, raw: source)
        view.pictures.rebuild(in: view, syntax: tokens, raw: source)
        let top = topMargin + view.pictures.leadingSpace
        if view.textContainerInset.top != top { view.textContainerInset.top = top }
        initialized = true
        activeLine = focusedLine(view)
        lastCaret = view.selectedRange.location
        paint(view, range: repaintRange(view, line: changed, previous: previous))
    }

    /// Change attributes without reloading source, resetting undo, or normalizing the caret.
    func restyle(_ view: MarkdownTextInput, typography: MarkdownTypography) {
        let selection = view.selectedRange
        self.typography = typography
        rebuild(view, source: source)
        if view.selectedRange != selection { view.selectedRange = selection }
    }

    func refreshSections(_ view: MarkdownTextInput) {
        guard initialized, view.markedTextRange == nil, length == view.textStorage.length else { return }
        view.sections.refresh(view, tokens: tokens, raw: source)
    }

    func revealSelection(_ view: UITextView) {
        guard !painting, initialized, length == view.textStorage.length else { return }
        normalizeCaret(view)
        if let input = view as? MarkdownTextInput { input.formulas.updateSelection(input) }
        let previous = activeLine
        activeLine = focusedLine(view)
        guard previous != activeLine else { return }
        if let previous { paint(view, range: previous) }
        if let activeLine { paint(view, range: activeLine) }
    }

    private func normalizeCaret(_ view: UITextView) {
        let selection = view.selectedRange
        guard !source, selection.length == 0, view.isFirstResponder, view.markedTextRange == nil else { return }
        let point = EditorDisplay.caret(selection.location, previous: lastCaret, tokens: tokens)
        lastCaret = point
        if point != selection.location, point <= length {
            view.selectedRange = NSRange(location: point, length: 0)
        }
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
        source ? codeFont : typography.bodyFont
    }

    private func bodyHeight(_ font: UIFont) -> CGFloat {
        MarkdownTypography.minimumHeight(size: font.pointSize, lineHeight: font.lineHeight,
                                         tablet: tablet, source: source)
    }

    private var codeFont: UIFont {
        let size = typography.size(for: source ? .source : .code)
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
            styleMarker(token, storage: storage)
        default:
            applyInline(token, to: storage)
        }
        if token.kind != .math { stylePunctuation(token, storage: storage) }
    }

    private func styleMarker(_ token: MarkdownToken, storage: NSTextStorage) {
        let mark = EditorDecoration(token, in: storage.string as NSString)
        let color: UIColor = source ? .secondaryLabel : (mark == nil ? .systemBlue : .clear)
        storage.addAttribute(.foregroundColor, value: color, range: token.range)
        if !source && token.kind != .rule { styleParagraph(token, in: storage) }
        if !source, token.kind == .quote {
            let editing = activeLine.map { NSLocationInRange(token.range.location, $0) } ?? false
            let marker = MarkdownCallout(quote: token.range, source: storage.string as NSString)
            marker?.decorate(in: storage, editing: editing)
        }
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
        let font = typography.headingFont(level, tablet: tablet)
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

    private func styleParagraph(_ token: MarkdownToken, in storage: NSTextStorage) {
        let text = storage.string as NSString
        let line = text.lineRange(for: token.range)
        let start = NSMaxRange(token.range)
        var end = start
        while end < NSMaxRange(line), [9, 32].contains(text.character(at: end)) { end += 1 }

        let paragraph = NSMutableParagraphStyle()
        paragraph.minimumLineHeight = bodyHeight(bodyFont)
        paragraph.paragraphSpacing = token.kind == .quote ? 4 : ListMarkerLayout.itemSpacing
        if token.kind == .marker {
            let indent = NSRange(location: line.location, length: token.range.location - line.location)
            paragraph.firstLineHeadIndent = positionMarker(token.range, indent: indent, in: storage)
        }
        let prefix = NSRange(location: line.location, length: end - line.location)
        // Measure the actual styled prefix, including whitespace and multi-digit numbers.
        // Leave room to write even in a deeply indented paragraph at accessibility sizes.
        let advance = storage.attributedSubstring(from: prefix).size().width
        paragraph.headIndent = min(120, paragraph.firstLineHeadIndent + advance)
        storage.addAttribute(.paragraphStyle, value: paragraph, range: line)
    }

    private func positionMarker(_ range: NSRange, indent: NSRange, in storage: NSTextStorage) -> CGFloat {
        let prefix = storage.attributedSubstring(from: indent)
        let layout = ListMarkerLayout(fontSize: bodyFont.pointSize, columns: MarkdownListIndent(prefix.string).columns)
        let marker = storage.attributedSubstring(from: range).size().width
        let side = max(0, (layout.column - marker) / 2)
        // Keep the real Markdown characters for selection, typing and undo.
        let space = NSMaxRange(range)
        if space < storage.length, (storage.string as NSString).character(at: space) == 32 {
            let width = (" " as NSString).size(withAttributes: [.font: bodyFont]).width
            storage.addAttribute(.kern, value: side + layout.gap - width, range: NSRange(location: space, length: 1))
        }
        return max(0, layout.leading + side - prefix.size().width)
    }

    private func revealed(_ range: NSRange) -> Bool {
        activeLine.map { NSIntersectionRange(range, $0).length > 0 } ?? false
    }

}

private extension MarkdownAppearance {
    func styleTask(_ token: MarkdownToken, checked: Bool, in storage: NSTextStorage) {
        guard !source else {
            let tone = checked ? UIColor.tintColor : UIColor.secondaryLabel
            storage.addAttribute(.foregroundColor, value: tone, range: token.range)
            return
        }
        let text = storage.string as NSString
        let line = text.lineRange(for: token.range)
        let start = NSMaxRange(token.range)
        var labelStart = start
        while labelStart < NSMaxRange(line), [9, 32].contains(text.character(at: labelStart)) {
            labelStart += 1
        }
        let label = NSRange(location: labelStart, length: NSMaxRange(line) - labelStart)
        if checked, label.length > 0 {
            storage.addAttribute(.foregroundColor, value: UIColor.secondaryLabel, range: label)
            storage.addAttribute(.strikethroughStyle, value: NSUnderlineStyle.single.rawValue, range: label)
        }
        // Keep five character advances for the button without replacing a source byte.
        let font = UIFont.monospacedSystemFont(ofSize: tablet ? 10.5 : 8.5, weight: .regular)
        storage.removeAttribute(.kern, range: token.range)
        storage.addAttributes([.font: font, .foregroundColor: UIColor.clear], range: token.range)
        let paragraph = taskParagraph(line: line, start: start, storage: storage)
        storage.addAttribute(.paragraphStyle, value: paragraph, range: line)
    }

    func taskParagraph(line: NSRange, start: Int, storage: NSTextStorage) -> NSParagraphStyle {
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

    func updateSyntax(_ view: MarkdownTextInput, edit: NSRange?) -> NSRange? {
        let caret = edit?.length == 0 && view.isFirstResponder ? edit?.location : nil
        let changed = syntax.update(view.text, mode: source ? .source : .styled, caret: caret)
        guard let changed, changed.location == activeLine?.location else { return nil }
        return changed
    }

    func previews(in view: MarkdownTextInput) -> EditorPreviewLayout {
        EditorPreviewLayout(length: length, blocks: view.formulas.items.map(\.span),
                            pictures: view.pictures.spans, editing: view.formulas.editing)
    }

    func repaintRange(_ view: MarkdownTextInput, line: NSRange?, previous: EditorPreviewLayout?) -> NSRange {
        let full = NSRange(location: 0, length: length)
        guard let line, line == activeLine, let previous else { return full }
        // Include neighboring paragraphs for TextKit's inherited attributes
        // and the spacing shared by a leading separator and the first heading.
        let start = max(0, line.location - 1)
        let end = min(length, NSMaxRange(line) + 1)
        let area = (view.textStorage.string as NSString).lineRange(for: NSRange(start..<end))
        return previews(in: view).canReuse(previous, outside: area) ? area : full
    }

    func paint(_ view: UITextView, range: NSRange) {
        painting = true
        defer { painting = false }
        let storage = view.textStorage
        let base = bodyAttributes()
        storage.beginEditing()
        storage.setAttributes(base, range: range)
        for token in tokens where NSIntersectionRange(token.range, range).length > 0 {
            apply(token, to: storage)
        }
        (view as? MarkdownTextInput)?.pictures.decorate(storage, range: range, active: nil)
        (view as? MarkdownTextInput)?.formulas.decorate(storage, range: range, font: bodyFont)
        storage.endEditing()
        view.typingAttributes = base
    }

    func stylePunctuation(_ token: MarkdownToken, storage: NSTextStorage) {
        guard token.range != token.content else { return }
        let visible = source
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
                storage.removeAttribute(.underlineStyle, range: range)
                storage.removeAttribute(.strikethroughStyle, range: range)
                storage.removeAttribute(.backgroundColor, range: range)
                storage.addAttribute(.font, value: UIFont.systemFont(ofSize: 0.1), range: range)
            }
        }
    }
}
