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
        guard blockTools != nil, case .apply(let action, nil) = tool else { return false }
        let wikilink = action == .wikilink && selection.length > 0
        guard action == .link || wikilink else { return false }
        let session = MarkdownLinkSession(editor: self, selection: selection, newWikilink: wikilink)
        // Keep raw Markdown template shortcuts away from existing links.
        if sourceMode, session?.draft.existing != true { return false }
        session?.present()
        return true
    }

    func insertBlock(_ choice: MarkdownChoice, at context: BlockMenu) {
        guard let input, input.isEditable, input.isFirstResponder, !sourceMode, !owner.currentMode(),
              input.markedTextRange == nil, context.matches(input.text, input.selectedRange) else { return }
        if let action = choice.action {
            if action.createsSourceBlock { return stageSource(action, in: input) }
            if MarkdownAction.blocks.contains(action) || action.timestamp != nil {
                command(.complete(context.insertion(action), timestamp: action.timestamp))
            } else {
                command(.apply(action))
            }
        } else if let action = choice.command {
            insertCommand(action, context: context, input: input)
        }
    }

    func stageSource(
        _ action: MarkdownAction, in input: MarkdownTextInput, replacing match: MarkdownCompletion? = nil,
        palette: MarkdownSourceInsertion.Origin? = nil
    ) {
        guard let tools = blockTools, tools.editor === self, !tools.editingForm, !owner.currentMode() else { return }
        if let palette {
            guard match == nil, let note = tools.session,
                  palette.matches(note: note.id, source: note.source, raw: note.raw) else { return }
        } else if !input.isFirstResponder { return }
        guard let insertion = MarkdownSourceInsertion(input.text, selection: input.selectedRange,
                                                      action: action, replacing: match),
              let session = MarkdownBlockSession(tools: tools, insertion: insertion) else { return }
        input.resignFirstResponder()
        tools.blockSession = session
    }

    private func insertCommand(_ action: MarkdownSlashCommand, context: BlockMenu, input: MarkdownTextInput) {
        guard let tools = blockTools else { return }
        switch action {
        case .callout: apply(context.callout)
        case .linkToNote:
            MarkdownLinkSession(editor: self, selection: context.selection, newWikilink: true)?.present()
        case .examples:
            input.resignFirstResponder()
            tools.showingExamples = true
        case .previousBlock, .nextBlock:
            tools.moveBlock(in: input, forward: action == .nextBlock)
        }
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
