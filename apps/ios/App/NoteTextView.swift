import SwiftUI
import UIKit

@MainActor
struct NoteTextView: UIViewRepresentable {
    @Binding var text: String
    @Binding var focused: Bool
    let sourceMode: Bool
    let readOnly: Bool
    let openLink: (String) -> Void
    let currentMode: () -> Bool
    let attach: (AttachmentInsertion) -> Void
    let insertedTimestamp: (MarkdownTimestamp) -> Void
    var pictureSource: EditorPictureSource?
    var tools: NoteEditorTools?
    var suggestions = MarkdownCatalog()
    var horizontalInset: CGFloat = 24
    var scrollTitle: EditorScrollTitle?
    var reading = false
    var onRefresh: EditorPullToSync.Action?
    var typography = EditorTypographyPreferences()

    func makeCoordinator() -> Coordinator { Coordinator(owner: self) }

    func makeUIView(context: Context) -> NoteInputContainer {
        // The UIKit factory bypasses Swift subclass storage initialization on iOS 18.
        // The designated initializer gives us TextKit 2 and initialized checkbox state.
        let view = context.coordinator.makeInput()
        view.backgroundColor = .clear
        view.keyboardDismissMode = .interactive
        view.textContainer.lineFragmentPadding = 0
        view.textContainer.widthTracksTextView = true
        view.textContainerInset = UIEdgeInsets(top: 2, left: horizontalInset, bottom: 76, right: horizontalInset)
        view.adjustsFontForContentSizeCategory = true
        view.alwaysBounceVertical = true
        view.accessibilityIdentifier = "note-text"
        view.accessibilityHint = tr("editor.placeholder")
        context.coordinator.install(on: view)
        return NoteInputContainer(input: view)
    }

    func sizeThatFits(
        _ proposal: ProposedViewSize, uiView: NoteInputContainer, context: Context
    ) -> CGSize? {
        guard let width = proposal.width, let height = proposal.height,
              width.isFinite, height.isFinite else { return nil }
        return CGSize(width: width, height: height)
    }

    func updateUIView(_ container: NoteInputContainer, context: Context) {
        let view = container.input
        guard context.coordinator.input === view else { return }
        container.displayInput(!reading)
        if view.textContainerInset.left != horizontalInset {
            view.textContainerInset.left = horizontalInset
            view.textContainerInset.right = horizontalInset
        }
        context.coordinator.update(self, in: view)
    }

    static func dismantleUIView(_ container: NoteInputContainer, coordinator: Coordinator) {
        guard coordinator.input === container.input else { return }
        coordinator.detach(container.input)
        container.input.removeFromSuperview()
    }
}

extension NoteTextView {
    @MainActor
    final class Coordinator: NSObject, UITextViewDelegate {
        private(set) var owner: NoteTextView
        private(set) weak var input: MarkdownTextInput?
        var sourceMode: Bool { owner.sourceMode }
        var blockTools: NoteEditorTools? { owner.tools }
        private let tools = MarkdownAccessory()
        private let pull = EditorPullToSync()
        private var typing = MarkdownTyping()
        let style = MarkdownAppearance()
        private var updating = false
        private var publishingEdit = false
        private var startsEditing = false
        var position: EditorPanePosition?
        var awaitingPush = false
        private var traits: (any UITraitChangeRegistration)?
        private weak var linkTap: UITapGestureRecognizer?
        private weak var menu: UIContextMenuInteraction?
        var linkCatalog: MarkdownCatalog { owner.suggestions }
        init(owner: NoteTextView) { self.owner = owner }

        func update(_ next: NoteTextView, in view: MarkdownTextInput) {
            let switchMode = owner.sourceMode != next.sourceMode
            let refreshedCatalog = owner.suggestions.id != next.suggestions.id
            owner = next
            updatePull(view)
            owner.tools?.editor = self
            tools.configure(next.suggestions)
            guard view.markedTextRange == nil else { tools.suspend(); return }
            updating = true
            defer { updating = false }
            view.isEditable = !next.readOnly
            view.smartDashesType = .no
            view.smartQuotesType = .no
            let picturesChanged = view.pictures.update(next.pictureSource)
            let typography = next.typography.value
            if needsReload(view, switchMode: switchMode) {
                style.typography = typography
                reload(view, switchMode: switchMode)
            } else if !publishingEdit {
                if style.typography != typography {
                    style.restyle(view, typography: typography)
                    owner.scrollTitle?.scroll(view)
                    refreshMatches()
                } else if picturesChanged { refresh(view) }
            }
            if refreshedCatalog { refreshSelection() }
            if view.window != nil, next.focused != view.isFirstResponder {
                DispatchQueue.main.async { [weak self] in self?.setFocus() }
            }
        }

        private func needsReload(_ view: MarkdownTextInput, switchMode: Bool) -> Bool {
            if switchMode || !style.initialized { return true }
            // Publishing the first character can synchronously render the previous binding.
            // Replacing TextKit storage mid-insertion moves the selection and breaks undo.
            guard !publishingEdit else { return false }
            return !view.text.utf8.elementsEqual(owner.text.utf8)
        }

        private func reload(_ view: MarkdownTextInput, switchMode: Bool) {
            if position != nil, !style.initialized, view.text.utf8.elementsEqual(owner.text.utf8) {
                refresh(view)
                return
            }
            let previous = view.selectedRange
            let length = owner.text.utf16.count
            let shift = switchMode ? length - view.text.utf16.count : 0
            let caret = min(length, max(0, previous.location + shift))
            let initial = !style.initialized && owner.focused
            view.text = owner.text
            view.undoManager?.removeAllActions(withTarget: view)
            let start = initial ? initialCursor(in: owner.text) : caret
            let selection = NSRange(location: start, length: min(previous.length, length - start))
            view.selectedRange = owner.tools?.importedCaret ?? selection
            owner.tools?.importedCaret = nil
            refresh(view)
        }

        func textViewDidBeginEditing(_ textView: UITextView) {
            owner.focused = true
            if let input { style.refreshSections(input) }
            refreshSelection()
        }

        func textViewDidEndEditing(_ textView: UITextView) {
            owner.focused = false
            if let input { style.refreshSections(input) }
            refreshSelection()
        }

        func textViewDidChange(_ textView: UITextView) {
            guard !updating, let input else { return }
            let marked = textView.markedTextRange != nil
            guard EditorInput.accepts(marked: marked, sourceMode: sourceMode, current: owner.currentMode()) else {
                typing.cancel()
                tools.suspend()
                return
            }
            if !sourceMode, let change = typing.consume(MarkdownSelection(textView.selectedRange, in: textView.text)) {
                apply(change)
                return
            }
            publishingEdit = true
            defer { publishingEdit = false }
            owner.text = textView.text
            refresh(input, edit: input.selectedRange)
        }

        func textViewDidChangeSelection(_ textView: UITextView) {
            guard !updating else { return }
            guard textView.markedTextRange == nil else { tools.suspend(); return }
            refreshSelection()
        }

        func textView(_ textView: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String) -> Bool {
            guard !updating else { return true }
            if let edit = richEdit(in: textView, range: range, replacement: text) {
                typing.cancel()
                apply(edit)
                return false
            }
            guard !owner.readOnly, textView.markedTextRange == nil,
                  range == textView.selectedRange else {
                typing.cancel()
                return true
            }
            if owner.sourceMode {
                typing.cancel()
            } else {
                typing.observe(textView.text, at: range, inserting: text)
            }
            guard text == "\n" else { return true }
            if tools.commitCurrent() { return false }
            guard !sourceMode, !owner.currentMode(),
                  let selection = MarkdownSelection(range, in: textView.text),
                  let edit = selection.listReturn(in: style.tokens) else { return true }
            apply(edit)
            return false
        }

        private func refresh(_ view: MarkdownTextInput, edit: NSRange? = nil) {
            guard view.markedTextRange == nil else { return }
            style.rebuild(view, source: owner.sourceMode, edit: edit)
            owner.scrollTitle?.refresh(view.text, tokens: style.tokens, raw: owner.sourceMode)
            owner.scrollTitle?.scroll(view)
            refreshSelection()
            refreshMatches()
        }

        private func refreshMatches() {
            guard let tools = owner.tools, tools.searching else { return }
            DispatchQueue.main.async { [weak tools] in tools?.refreshSearch() }
        }

        private func updatePull(_ view: UITextView) {
            pull.update(view, action: owner.focused || owner.readOnly ? nil : owner.onRefresh)
        }

        private func refreshSelection() {
            guard let input, !style.painting else { return }
            updatePull(input)
            style.revealSelection(input)
            tools.update(input, source: owner.sourceMode, syntax: style.tokens)
        }

        func command(_ action: MarkdownTool) {
            guard let input, input.isEditable, !owner.readOnly, input.markedTextRange == nil else { return }
            if presentLink(for: action, selection: input.selectedRange) { return }
            execute(action, on: input)
            if let kind = action.timestamp { owner.insertedTimestamp(kind) }
        }

        private func execute(_ action: MarkdownTool, on input: MarkdownTextInput) {
            switch action {
            case .apply(let action):
                apply(action.edit(in: input.text, selection: input.selectedRange, sourceMode: sourceMode,
                                  placeholder: MarkdownPlaceholder(action.sourcePlaceholder)))
            case .complete(let edit, _, let command): complete(edit, command: command, in: input)
            case .clipboard: pastePlainText(input)
            case .attachment:
                owner.attach(AttachmentInsertion(text: input.text, raw: sourceMode, range: input.selectedRange))
            case .undo: input.undoManager?.undo()
            case .redo: input.undoManager?.redo()
            case .done: input.resignFirstResponder()
            }
        }

        private func pastePlainText(_ input: MarkdownTextInput) {
            guard let value = input.clipboardText(), !value.isEmpty else { return }
            let range = input.selectedRange
            apply(richEdit(in: input, range: range, replacement: value) ?? MarkdownEdit(range, value))
        }

        func apply(_ edit: MarkdownEdit, focus: Bool = true) {
            guard let input, input.isEditable, !owner.readOnly,
                  Range(edit.range, in: input.text) != nil else { return }
            if edit.range.length == 0 && edit.replacement.isEmpty {
                if focus { input.becomeFirstResponder() }
                input.selectedRange = edit.selection
                input.scrollRangeToVisible(edit.selection)
                return
            }
            updating = true
            if focus { input.becomeFirstResponder() }
            input.selectedRange = edit.range
            if edit.replacement.isEmpty && edit.range.length > 0 {
                input.deleteBackward()
            } else {
                input.insertText(edit.replacement)
            }
            input.selectedRange = edit.selection
            updating = false
            textViewDidChange(input)
            input.scrollRangeToVisible(input.selectedRange)
        }

        func followLink(_ target: String) { owner.openLink(target) }
        private var editableBody: MarkdownTextInput? {
            guard let input, input.isEditable, !owner.sourceMode, !owner.readOnly else { return nil }
            return input
        }

        private func toggleTask(_ marker: MarkdownTaskMarker) {
            guard let input = editableBody else { return }
            guard input.markedTextRange == nil, input.taskMarkers.contains(marker),
                  let edit = MarkdownEdit.toggleTask(in: input.text, at: marker.range.location),
                  let span = input.textRange(for: edit.range) else { return }
            let selection = input.selectedRange
            updating = true
            input.replace(span, withText: edit.replacement)
            input.selectedRange = selection
            updating = false
            textViewDidChange(input)
        }
    }
}

extension NoteTextView.Coordinator {

    func makeInput() -> MarkdownTextInput {
        position = owner.tools?.resumePane(owner)
        return position?.takeInput(replacing: owner.tools?.editor)
            ?? MarkdownTextInput(frame: .zero, textContainer: nil)
    }

    func detach(_ view: MarkdownTextInput) {
        view.pictures.discard()
        view.delegate = nil
        view.refreshControl = nil
        view.onWindow = nil
        view.onCompositionEnd = nil
        view.onShortcut = nil
        view.onTask = nil
        view.inputAccessoryView = nil
        if let traits { view.unregisterForTraitChanges(traits) }
        if let linkTap { view.removeGestureRecognizer(linkTap) }
        if let menu { view.removeInteraction(menu) }
        input = nil
        guard let tools = owner.tools, tools.editor === self else { return }
        tools.editor = nil
        tools.panePosition?.retainForUndo(view)
    }

    func install(on view: MarkdownTextInput) {
        input = view
        owner.tools?.editor = self
        view.delegate = self
        view.inputAccessoryView = tools
        view.onWindow = { [weak self] in self?.setFocus() }
        view.onTask = { [weak self] in self?.toggleTask($0) }
        tools.host = view
        tools.configure(owner.suggestions)
        view.onCompositionEnd = { [weak self, weak view] in
            guard let self, let view else { return }
            self.textViewDidChange(view)
        }
        view.onShortcut = { [weak self] in self?.command($0) }
        tools.onCommand = { [weak self] in self?.command($0) }
        let tap = UITapGestureRecognizer(target: self, action: #selector(tapped(_:)))
        tap.delegate = self
        view.addGestureRecognizer(tap)
        linkTap = tap
        let interaction = UIContextMenuInteraction(delegate: self)
        view.addInteraction(interaction)
        menu = interaction
        let changes: [UITrait] = [UITraitPreferredContentSizeCategory.self, UITraitHorizontalSizeClass.self]
        traits = view.registerForTraitChanges(changes) { [weak self] (view: MarkdownTextInput, _: UITraitCollection) in
            self?.refresh(view)
        }
    }
}

extension NoteTextView.Coordinator: UIGestureRecognizerDelegate {

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
        guard let input, input.markedTextRange == nil, !(touch.view is UIControl) else { return false }
        startsEditing = !input.isFirstResponder && input.isEditable
        return true
    }

    func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
        let flags = gestureRecognizer.modifierFlags
        if MarkdownLinkDraft.opens(command: flags.contains(.command), control: flags.contains(.control)) {
            return linkToken(at: gestureRecognizer.location(in: input)) != nil
        }
        return startsEditing && flags.isEmpty
    }
    @objc private func tapped(_ gesture: UITapGestureRecognizer) {
        guard let input, input.markedTextRange == nil else { return }
        let point = gesture.location(in: input)
        if gesture.modifierFlags.isEmpty {
            placeCaret(at: point, in: input)
            return
        }
        guard let token = linkToken(at: point), let target = token.target else { return }
        let wiki = token.isWikilink(in: input.text as NSString)
        followLink(ReadingImage.destination(target).navigationTarget(wiki: wiki))
    }

    private func placeCaret(at point: CGPoint, in input: MarkdownTextInput) {
        guard input.isEditable, !owner.readOnly, let position = input.closestPosition(to: point) else { return }
        // The blank lines around a new heading look like one empty page.
        // Resume at the title until there is actual content to hit-test.
        let standard = input.textStorage.length == NoteFactory.emptyDraftBody.utf16.count
            && input.textStorage.string == NoteFactory.emptyDraftBody
        let empty = !sourceMode && (standard || owner.tools?.session?.pristine == true)
        let index = empty ? initialCursor(in: input.textStorage.string)
            : input.offset(from: input.beginningOfDocument, to: position)
        input.beginEditing(at: NSRange(location: index, length: 0))
    }
}
