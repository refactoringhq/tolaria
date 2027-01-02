import SwiftUI
import UIKit

@Observable @MainActor
final class MarkdownBlockSession: Identifiable {
    enum Category { case table, source }

    let id = UUID()
    private let blocks: MarkdownBlocks
    private let position: Int
    private weak var editor: NoteTextView.Coordinator?
    private weak var tools: NoteEditorTools?
    private let resume: Bool
    private var creation: SourceCreation?
    private var inserted = false
    var tables: [MarkdownTable]
    var sources: [MarkdownSourceBlock]
    var selected: Int
    let category: Category

    init?(tools: NoteEditorTools, blocks: MarkdownBlocks, category: Category, at offset: Int? = nil) {
        guard let editor = tools.editor, !editor.sourceMode, let input = editor.input else { return nil }
        guard input.isEditable, input.markedTextRange == nil, blocks.matches(input.text) else { return nil }
        let ranges = category == .table ? blocks.tables.map(\.range) : blocks.sources.map(\.range)
        guard !ranges.isEmpty else { return nil }
        let location = offset ?? input.selectedRange.location
        selected = ranges.firstIndex { $0.includesCaret(location) } ?? 0
        self.category = category
        self.tools = tools
        self.editor = editor
        self.blocks = blocks
        resume = input.isFirstResponder
        position = location
        tables = blocks.tables
        sources = blocks.sources
    }

    init?(tools: NoteEditorTools, insertion: MarkdownSourceInsertion) {
        guard let editor = tools.editor, let input = editor.input, let note = tools.session,
              let creation = SourceCreation(insertion, input: input, note: note),
              creation.isCurrent(editor, input: input, note: note) else { return nil }
        self.creation = creation
        self.tools = tools
        self.editor = editor
        category = .source
        blocks = insertion.blocks
        position = input.selectedRange.location
        resume = input.isFirstResponder
        selected = 0
        tables = []
        sources = insertion.blocks.sources
    }

    var creationTitle: String? {
        guard let action = creation?.insertion.action else { return nil }
        return action.blockTitle ?? action.label
    }

    var initialCell: MarkdownTable.Position {
        let table = blocks.tables[selected]
        let index = table.range.includesCaret(position) ? position : table.range.location
        return table.position(at: index)
    }

    var titles: [String] {
        switch category {
        case .table: return blocks.tables.map(\.title)
        case .source: return blocks.sources.map(\.title)
        }
    }

    private var edit: MarkdownEdit? {
        guard let editor, editor === tools?.editor, !editor.sourceMode else { return nil }
        guard let input = editor.input, input.isEditable, input.markedTextRange == nil else { return nil }
        if let creation {
            guard let note = tools?.session, creation.isCurrent(editor, input: input, note: note) else { return nil }
            return creation.insertion.edit(sources[selected], in: input.text, selection: input.selectedRange)
        }
        switch category {
        case .table: return blocks.edit(tables[selected], in: input.text)
        case .source: return blocks.edit(sources[selected], in: input.text)
        }
    }

    var canSave: Bool { edit != nil }

    /// Clearing a heading or typing an unfinished language can temporarily prevent saving.
    /// Keep the draft in its sheet until the user fixes the input, reverts it or cancels.
    var hasChanges: Bool {
        switch category {
        case .table:
            guard let draft = tables[selected].rendered, let initial = blocks.tables[selected].rendered else {
                return true
            }
            return !draft.utf8.elementsEqual(initial.utf8)
        case .source:
            let draft = sources[selected]
            let initial = blocks.sources[selected]
            return !draft.content.utf8.elementsEqual(initial.content.utf8)
                || !draft.language.utf8.elementsEqual(initial.language.utf8)
                || !draft.metadata.utf8.elementsEqual(initial.metadata.utf8)
        }
    }

    func save() {
        guard let edit, let editor else { return }
        if creation != nil {
            guard tools?.blockSession === self, let input = editor.input else { return }
            let expected = edit.applying(to: input.text)
            editor.apply(edit, focus: false)
            guard input.text.utf8.elementsEqual(expected.utf8) else { return }
            inserted = true
            tools?.blockSession = nil
            return
        }
        editor.apply(edit, focus: false)
        tools?.blockSession = nil
    }

    func resumeEditing() {
        guard resume, let editor, editor === tools?.editor, let input = editor.input else { return }
        guard let creation else {
            if input.isEditable { input.becomeFirstResponder() }
            return
        }
        guard let note = tools?.session, creation.isAttached(editor, input: input, note: note) else { return }
        if inserted { input.becomeFirstResponder(); return }
        guard creation.isCurrent(editor, input: input, note: note) else { return }
        input.beginEditing(at: creation.insertion.context.selection)
    }
}

@MainActor
private struct SourceCreation {
    let insertion: MarkdownSourceInsertion
    private let origin: MarkdownSourceInsertion.Origin
    private weak var original: MarkdownTextInput?

    init?(_ insertion: MarkdownSourceInsertion, input: MarkdownTextInput, note: EditorSession) {
        guard insertion.context.matches(input.text, input.selectedRange) else { return nil }
        self.insertion = insertion
        original = input
        origin = .init(note: note.id, source: note.source)
    }

    func isAttached(_ editor: NoteTextView.Coordinator, input: MarkdownTextInput, note: EditorSession) -> Bool {
        original === input && input.window != nil && input.isEditable && input.markedTextRange == nil
            && origin.note == note.id && editor.blockTools === note.tools && note.tools.editor === editor
            && editable(editor, note: note)
    }

    private func editable(_ editor: NoteTextView.Coordinator, note: EditorSession) -> Bool {
        !note.suspended && !note.reading && !note.raw && !editor.sourceMode && !editor.owner.currentMode()
    }

    func isCurrent(_ editor: NoteTextView.Coordinator, input: MarkdownTextInput, note: EditorSession) -> Bool {
        isAttached(editor, input: input, note: note)
            && origin.matches(note: note.id, source: note.source, raw: note.raw)
            && insertion.context.matches(note.text, insertion.context.selection)
            && insertion.context.matches(input.text, insertion.context.selection)
    }
}

private extension NSRange {
    func includesCaret(_ offset: Int) -> Bool { location <= offset && offset <= NSMaxRange(self) }
}

private extension MarkdownSourceBlock {
    var title: String {
        switch kind {
        case .math: return tr("editor.slash.math")
        case .whiteboard: return boardAttribute(.id) ?? tr("editor.formatting.whiteboard")
        case .mermaid: return tr("editor.formatting.mermaid")
        case .code: return language.isEmpty ? tr("editor.formatting.codeBlock") : language
        }
    }
}

struct MarkdownBlockOptions: View {
    let tools: NoteEditorTools
    let editor: EditorSession

    var body: some View {
        let blocks = MarkdownBlocks(editor.text)
        CalloutStyleMenu(tools: tools, editor: editor)
        if !blocks.tables.isEmpty {
            Button(tr("editor.table.edit"), phosphor: "table") {
                tools.blockSession = MarkdownBlockSession(tools: tools, blocks: blocks, category: .table)
            }
            .accessibilityIdentifier("note.table.edit")
        }
        if !blocks.sources.isEmpty {
            Button(tr("editor.sourceBlock.edit"), phosphor: "code") {
                tools.blockSession = MarkdownBlockSession(tools: tools, blocks: blocks, category: .source)
            }
            .accessibilityIdentifier("note.source.edit")
        }
    }
}

extension NoteTextView.Coordinator {
    func textView(
        _ textView: UITextView, editMenuForTextIn range: NSRange, suggestedActions: [UIMenuElement]
    ) -> UIMenu? {
        guard textView.isEditable, textView.markedTextRange == nil else { return nil }
        let links = linkActions(for: range)
        if sourceMode { return links.isEmpty ? nil : UIMenu(children: links + suggestedActions) }
        let blocks = MarkdownBlocks(textView.text)
        let offset = range.location
        let element: UIMenuElement
        if let table = blocks.tables.first(where: { $0.range.includesCaret(offset) }) {
            element = tableMenu(table, blocks: blocks, at: offset)
        } else if blocks.sources.contains(where: { $0.range.includesCaret(offset) }) {
            element = openAction(.source, blocks: blocks, at: offset)
        } else {
            return links.isEmpty ? nil : UIMenu(children: links + suggestedActions)
        }
        return UIMenu(children: links + [element] + suggestedActions)
    }

    private func openAction(
        _ category: MarkdownBlockSession.Category, blocks: MarkdownBlocks, at offset: Int
    ) -> UIAction {
        let title = category == .table ? "editor.table.edit" : "editor.sourceBlock.edit"
        return UIAction(title: tr(title)) { [weak self] _ in
            guard let tools = self?.blockTools else { return }
            tools.blockSession = MarkdownBlockSession(tools: tools, blocks: blocks, category: category, at: offset)
        }
    }

    private func tableMenu(_ table: MarkdownTable, blocks: MarkdownBlocks, at index: Int) -> UIMenu {
        let cell = table.position(at: index)
        let edit = openAction(.table, blocks: blocks, at: index)
        let operations = TableOperation.available(for: cell, in: table)
        let commands = operations.map { command in
            UIAction(title: command.title, image: UIImage.phosphor(command.symbol)) { [weak self] _ in
                guard let self, !sourceMode, let input, input.markedTextRange == nil else { return }
                var draft = table
                command.perform(on: &draft, at: cell)
                if let change = blocks.edit(draft, in: input.text) { apply(change) }
            }
        }
        return UIMenu(title: tr("editor.formatting.table"), children: [edit] + commands)
    }
}
