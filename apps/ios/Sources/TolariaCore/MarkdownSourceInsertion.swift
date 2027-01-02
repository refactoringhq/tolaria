import Foundation

extension MarkdownAction {
    var createsSourceBlock: Bool {
        switch self {
        case .codeBlock, .mathBlock, .mermaid, .whiteboard: true
        default: false
        }
    }

    /// Insert templates beside selected text. Inline formatting still acts on the selection.
    func toolbarEdit(
        in text: String, selection: NSRange, sourceMode: Bool = false, placeholder: MarkdownPlaceholder = ""
    ) -> MarkdownEdit? {
        guard let context = BlockMenu(text, selection) else { return nil }
        let target = Self.blocks.contains(self) || timestamp != nil ? context.insertionPoint : selection
        return edit(in: text, selection: target, sourceMode: sourceMode, placeholder: placeholder)
    }
}

/// Edit the standalone template, never the open note, until the user confirms.
struct MarkdownSourceInsertion {
    /// The text view excludes frontmatter, so also check the session's full Markdown revision.
    struct Origin {
        let note: UUID
        let source: String

        func matches(note: UUID, source: String, raw: Bool) -> Bool {
            !raw && note == self.note && source.utf8.elementsEqual(self.source.utf8)
        }
    }

    let action: MarkdownAction
    let context: BlockMenu
    let blocks: MarkdownBlocks
    private let template: MarkdownEdit
    private let continuation: Paragraph

    init?(_ text: String, selection: NSRange, action: MarkdownAction, replacing match: MarkdownCompletion? = nil) {
        guard action.createsSourceBlock, let context = BlockMenu(text, selection) else { return nil }
        let generated: MarkdownEdit
        if let match {
            guard match.matches(text, selection: selection), let range = match.slashRange else { return nil }
            generated = action.slashEdit(in: text, range: range)
        } else {
            generated = context.insertion(action)
        }
        guard let span = MarkdownSelection(generated.range, in: text) else { return nil }
        continuation = Paragraph(at: span)
        let source = generated.replacement.replacingOccurrences(of: "\n", with: continuation.newline)
        template = MarkdownEdit(generated.range, source)
        self.action = action
        self.context = context
        blocks = MarkdownBlocks(template.replacement)
        guard blocks.sources.count == 1 else { return nil }
    }

    func edit(_ draft: MarkdownSourceBlock, in text: String, selection: NSRange) -> MarkdownEdit? {
        guard context.matches(text, selection), blocks.sources.first?.id == draft.id,
              let source = draft.rendered, let bounds = Range(draft.range, in: template.replacement) else { return nil }
        let block = template.replacement[..<bounds.lowerBound] + source
        let caret = NSRange(location: block.utf16.count + continuation.offset, length: 0)
        return MarkdownEdit(template.range, block + continuation.separator, selecting: caret)
    }
}

private extension MarkdownSourceInsertion {
    /// Reuse the note's own blank line. If another paragraph follows, leave its leading newline intact.
    struct Paragraph {
        let newline: String
        let separator: String
        let offset: Int

        init(at span: MarkdownSelection) {
            let existing = span.after.prefix(2).prefix(while: \.isNewline)
            newline = String(existing.first ?? span.before.last(where: \.isNewline) ?? "\n")
            separator = String(repeating: newline, count: 2 - existing.count)
            let atEnd = existing.endIndex == span.after.endIndex
            offset = (separator + existing).prefix(atEnd ? 2 : 1).utf16.count
        }
    }
}
