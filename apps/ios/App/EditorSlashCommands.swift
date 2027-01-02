import UIKit

extension MarkdownSlashCommand {
    var label: String {
        if self == .examples { return tr("tableOfContents.examples") }
        return tr("editor.slash." + rawValue)
    }

    var symbol: String {
        switch self {
        case .callout: "lightbulb"
        case .linkToNote: "link"
        case .examples: "book-open"
        case .previousBlock: "arrow-up"
        case .nextBlock: "arrow-down"
        }
    }
}

extension NoteTextView.Coordinator {
    func presentLink(for tool: MarkdownTool, selection: NSRange) -> Bool {
        guard !sourceMode, blockTools != nil, case .apply(let action) = tool else { return false }
        let wikilink = action == .wikilink && selection.length > 0
        guard action == .link || wikilink else { return false }
        MarkdownLinkSession(editor: self, selection: selection, newWikilink: wikilink)?.present()
        return true
    }

    func complete(_ edit: MarkdownEdit, command: MarkdownSlashCommand?, in input: MarkdownTextInput) {
        guard let command else { apply(edit); return }
        guard !sourceMode, let tools = blockTools else { return }
        switch command {
        case .callout:
            apply(edit)
        case .linkToNote:
            // Opening or cancelling the form must leave the entire query in the note.
            MarkdownLinkSession(editor: self, replacingSlash: edit)?.present()
        case .examples:
            apply(edit)
            input.resignFirstResponder()
            tools.showingExamples = true
        case .previousBlock, .nextBlock:
            apply(edit)
            tools.moveBlock(in: input, forward: command == .nextBlock)
        }
    }
}

extension NoteEditorTools {
    func resumeAfterExamples() {
        guard let input = editor?.input, input.window != nil, input.isEditable else { return }
        input.becomeFirstResponder()
    }

    /// The user may type again, move the caret or switch notes during parsing.
    fileprivate func moveBlock(in input: MarkdownTextInput, forward: Bool) {
        let caret = input.selectedRange
        Task { [weak self, weak input] in
            guard let self, let input, let outline = await loadOutline(),
                  editor?.input === input, input.isFirstResponder, input.selectedRange == caret,
                  let target = outline.adjacent(to: caret, forward: forward) else { return }
            _ = jump(to: target, in: outline)
        }
    }
}
