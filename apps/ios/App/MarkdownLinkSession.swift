import UIKit

@MainActor
final class MarkdownLinkSession: Identifiable {
    let id = UUID()
    let draft: MarkdownLinkDraft
    let sourcePath: String
    let noteID: UUID
    private(set) var retargeting = false
    private let raw: Bool
    private weak var editor: NoteTextView.Coordinator?
    private weak var tools: NoteEditorTools?
    private weak var originalInput: MarkdownTextInput?
    private let selection: NSRange
    private let restoreKeyboard: Bool
    private var applied = false

    convenience init?(editor: NoteTextView.Coordinator, selection: NSRange, newWikilink: Bool = false) {
        self.init(editor: editor) { input in
            if editor.sourceMode {
                return .source(input.text, selection: selection, newWikilink: newWikilink)
            }
            return MarkdownLinkDraft(input.text, selection: selection, syntax: editor.style.tokens,
                                     newWikilink: newWikilink)
        }
    }

    convenience init?(editor: NoteTextView.Coordinator, replacingSlash edit: MarkdownEdit) {
        self.init(editor: editor) { input in
            MarkdownLinkDraft(input.text, replacingSlash: edit, at: input.selectedRange, syntax: editor.style.tokens)
        }
    }

    private init?(editor: NoteTextView.Coordinator, makeDraft: (MarkdownTextInput) -> MarkdownLinkDraft?) {
        guard let input = editor.input, input.markedTextRange == nil,
              let note = editor.blockTools?.session, note.raw == editor.sourceMode,
              let draft = makeDraft(input) else { return nil }
        noteID = note.id
        sourcePath = note.note.path
        raw = note.raw
        self.editor = editor
        tools = editor.blockTools
        originalInput = input
        self.draft = draft
        self.selection = input.selectedRange
        restoreKeyboard = input.isFirstResponder
    }

    private var attachedInput: MarkdownTextInput? {
        guard let editor, let tools, tools === editor.blockTools, editor === tools.editor,
              sameNote(in: tools), editor.sourceMode == raw, editor.owner.currentMode() == raw,
              let input = editor.input, input === originalInput, input.window != nil,
              input.markedTextRange == nil else { return nil }
        return input
    }

    private func sameNote(in tools: NoteEditorTools) -> Bool {
        guard let note = tools.session else { return false }
        return note.id == noteID && note.raw == raw && note.note.path.utf8.elementsEqual(sourcePath.utf8)
    }

    private var current: MarkdownTextInput? {
        guard let input = attachedInput, draft.matches(input.text),
              let note = tools?.session, draft.matches(note.text) else { return nil }
        return input
    }

    func present(retargeting: Bool = false) {
        guard let input = current, input.isEditable, let tools, !tools.editingForm else { return }
        self.retargeting = retargeting
        input.resignFirstResponder()
        tools.linkSession = self
    }

    func restore() {
        guard let input = attachedInput, input.isEditable else { return }
        if !applied {
            guard draft.matches(input.text), Range(selection, in: input.text) != nil else { return }
            input.selectedRange = selection
        }
        if restoreKeyboard { input.becomeFirstResponder() }
    }

    func save(_ fields: MarkdownLinkDraft.LinkFields, model: Workspace) -> Bool {
        guard model.editor?.id == noteID, let input = current, input.isEditable else { return false }
        if let target = fields.selected, !target.matches(model.referenceLinks) { return false }
        guard let edit = draft.edit(in: input.text, fields: fields) else { return false }
        return commit(edit)
    }

    func commit(_ edit: MarkdownEdit) -> Bool {
        guard let editor, let input = current, input.isEditable,
              let note = tools?.session, !note.suspended, !note.reading else { return false }
        let expected = edit.applying(to: input.text)
        editor.apply(edit, focus: false)
        applied = input.text.utf8.elementsEqual(expected.utf8)
        return applied
    }

    func candidates(_ query: String, in library: Library) -> [Note] {
        let paths = editor?.linkCatalog.linkPaths(matching: query) ?? []
        return paths.compactMap { library[$0] }.filter { !$0.archived }
    }

    func actions() -> [UIMenuElement] {
        guard let input = current, draft.existing else { return [] }
        var result = [UIMenuElement]()
        let destination = draft.actionTarget(from: sourcePath)
        if let target = destination {
            result.append(action("sharing.sharedWithMe.open", "arrow.up.forward.square") { [self] in open(target) })
        }
        if input.isEditable {
            result.append(action("mobile.native.editLink", "pencil") { [self] in present() })
            result.append(action("mobile.native.changeTarget", "link") { [self] in present(retargeting: true) })
        }
        if let target = destination {
            result.append(action("filePreview.copyDeepLink", "doc.on.doc") { [self] in copy(target) })
            result.append(action("sharing.share.button", "square.and.arrow.up") { [self] in share(target) })
        }
        if input.isEditable {
            result.append(action("common.remove", "minus.circle") { [self] in unlink() })
        }
        return result
    }

    private func open(_ target: String) {
        if current != nil { editor?.followLink(target.navigationTarget(wiki: draft.wiki)) }
    }

    private func copy(_ target: String) {
        if current != nil { UIPasteboard.general.string = target }
    }

    func unlink() {
        guard let input = current, let edit = draft.unlink(in: input.text) else { return }
        _ = commit(edit)
    }

    private func action(_ key: String, _ symbol: String, run: @escaping @MainActor () -> Void) -> UIAction {
        UIAction(title: tr(key), image: UIImage.phosphor(symbol)) { _ in run() }
    }

    private func share(_ target: String) {
        guard let input = current, let range = input.textRange(for: draft.range) else { return }
        let chain = sequence(first: input as UIResponder, next: { $0.next })
        guard let controller = chain.first(where: { $0 is UIViewController }) as? UIViewController,
              controller.presentedViewController == nil else { return }
        let sheet = UIActivityViewController(activityItems: [target], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = input
        let rect = input.firstRect(for: range).intersection(input.bounds)
        sheet.popoverPresentationController?.sourceRect = rect.isEmpty ? input.bounds : rect
        controller.present(sheet, animated: true)
    }
}

extension NoteTextView.Coordinator: UIContextMenuInteractionDelegate {
    func linkToken(at point: CGPoint) -> MarkdownToken? {
        guard !sourceMode, let input, input.markedTextRange == nil else { return nil }
        guard let position = input.closestPosition(to: point) else { return nil }
        let index = input.offset(from: input.beginningOfDocument, to: position)
        guard let token = style.interactive(at: index), let range = input.textRange(for: token.range) else {
            return nil
        }
        let rects = input.selectionRects(for: range)
        return rects.contains { $0.rect.insetBy(dx: -5, dy: -5).contains(point) } ? token : nil
    }

    func contextMenuInteraction(
        _ interaction: UIContextMenuInteraction, configurationForMenuAtLocation location: CGPoint
    ) -> UIContextMenuConfiguration? {
        guard let token = linkToken(at: location) else { return nil }
        let items = linkActions(for: token.range)
        guard !items.isEmpty else { return nil }
        let identifier = NSValue(range: token.range)
        return UIContextMenuConfiguration(identifier: identifier, previewProvider: nil) { _ in
            UIMenu(title: tr("editor.formatting.link"), children: items)
        }
    }

    func contextMenuInteraction(
        _ interaction: UIContextMenuInteraction, configuration: UIContextMenuConfiguration,
        highlightPreviewForItemWithIdentifier identifier: NSCopying
    ) -> UITargetedPreview? {
        linkPreview(for: configuration)
    }

    func contextMenuInteraction(
        _ interaction: UIContextMenuInteraction, configuration: UIContextMenuConfiguration,
        dismissalPreviewForItemWithIdentifier identifier: NSCopying
    ) -> UITargetedPreview? {
        linkPreview(for: configuration)
    }

    private func linkPreview(for configuration: UIContextMenuConfiguration) -> UITargetedPreview? {
        guard let input, input.window != nil, !sourceMode,
              let range = (configuration.identifier as? NSValue)?.rangeValue,
              style.tokens.contains(where: { $0.range == range && $0.target != nil }),
              let selection = input.textRange(for: range) else { return nil }
        let lines = input.selectionRects(for: selection).compactMap { part -> NSValue? in
            let visible = part.rect.intersection(input.bounds)
            return visible.isEmpty ? nil : NSValue(cgRect: visible)
        }
        guard !lines.isEmpty else { return nil }
        return UITargetedPreview(view: input, parameters: UIPreviewParameters(textLineRects: lines))
    }

    func linkActions(for range: NSRange) -> [UIMenuElement] {
        guard let session = MarkdownLinkSession(editor: self, selection: range) else { return [] }
        return session.actions()
    }
}
