import UIKit

extension NoteTextView.Coordinator {
    func command(_ action: MarkdownTool) {
        guard let input, input.isEditable, !owner.readOnly, input.markedTextRange == nil else { return }
        if presentLink(for: action, selection: input.selectedRange) { return }
        execute(action, on: input)
        if let kind = action.timestamp { owner.insertedTimestamp(kind) }
    }

    private func execute(_ action: MarkdownTool, on input: MarkdownTextInput) {
        switch action {
        case .apply(let action, let query): format(action, in: input, replacing: query)
        case .complete(let edit, _, let command): complete(edit, command: command, in: input)
        case .clipboard: pastePlainText(input)
        case .attachment:
            owner.attach(AttachmentInsertion(text: input.text, raw: sourceMode, range: input.selectedRange))
        case .undo: input.undoManager?.undo()
        case .redo: input.undoManager?.redo()
        case .done: input.resignFirstResponder()
        }
    }

    private func format(_ action: MarkdownAction, in input: MarkdownTextInput, replacing query: MarkdownCompletion?) {
        if !sourceMode, action.createsSourceBlock { return stageSource(action, in: input, replacing: query) }
        guard query == nil else { return }
        let placeholder = MarkdownPlaceholder(action.sourcePlaceholder)
        if let edit = action.toolbarEdit(in: input.text, selection: input.selectedRange,
                                         sourceMode: sourceMode, placeholder: placeholder) { apply(edit) }
    }

    private func pastePlainText(_ input: MarkdownTextInput) {
        guard let value = input.clipboardText(), !value.isEmpty else { return }
        let range = input.selectedRange
        apply(richEdit(in: input, range: range, replacement: value) ?? MarkdownEdit(range, value))
    }
}

extension MarkdownAccessory {
    func toolbarButtons() -> [UIButton] {
        let more = menu("dots-three", "more", [.strikethrough, .code, .highlight, .quote], extra: [
            action(.clipboard, tr("command.note.pastePlainText"), image: .phosphor("clipboard-text")),
            tableCommands()
        ])
        if sourceMode {
            return [
                button("text-b", MarkdownAction.bold.label, .apply(.bold)),
                button("text-italic", MarkdownAction.italic.label, .apply(.italic)),
                button("link", MarkdownAction.link.label, .apply(.link)),
                menu("text-h", "headings", MarkdownAction.headings + [.paragraph]),
                menu("list-bullets", "lists", MarkdownAction.lists + [.indent, .outdent]),
                insertMenu(), more
            ]
        }
        let task = button("list-checks", MarkdownAction.taskList.label, .apply(.taskList))
        let link = noteLinkButton()
        if UIDevice.current.userInterfaceIdiom == .pad {
            return [
                textMenu(), button("text-b", MarkdownAction.bold.label, .apply(.bold)),
                button("text-italic", MarkdownAction.italic.label, .apply(.italic)),
                more, task, link, blockButton(plus: true)
            ]
        }
        return [blockButton(plus: false), textMenu(), task, link, insertMenu(), more]
    }

    private func noteLinkButton() -> UIButton {
        let title = MarkdownSlashCommand.linkToNote.label
        let control = button("link", title)
        control.formats = [.wikilink]
        control.addAction(UIAction { [weak self] _ in
            guard let self, let input = self.host, let context = BlockMenu(input.text, input.selectedRange) else {
                return
            }
            let link = MarkdownChoice(trigger: .slash, title: title, insertion: "", command: .linkToNote)
            self.onBlock?(link, context)
        }, for: .touchUpInside)
        return control
    }

    private func blockButton(plus: Bool) -> UIButton {
        let control = button("plus", tr("editor.slash.insertBlock"))
        control.accessibilityIdentifier = "note.blocks.open"
        if !plus {
            control.titleLabel?.font = .systemFont(ofSize: 22, weight: .semibold)
            control.setTitle("/", for: .normal)
            control.setTitleColor(.tintColor, for: .normal)
        }
        control.addAction(UIAction { [weak self] _ in self?.openBlocks() }, for: .touchUpInside)
        return control
    }

    private func textMenu() -> UIButton {
        let control = button("text-aa", tr("editor.formatting.text"))
        let inline: [MarkdownAction] = [.bold, .italic, .strikethrough, .code, .highlight]
        control.formats = inline + MarkdownAction.headings
        let lists = UIMenu(title: tr("editor.formatting.lists"), image: .phosphor("list-bullets"),
                           children: [formatActions(MarkdownAction.lists + [.indent, .outdent])])
        let insert = UIMenu(title: tr("editor.formatting.insert"), image: .phosphor("plus"), children: insertActions())
        control.menu = UIMenu(children: [
            UIMenu(options: [.displayInline, .displayAsPalette], children: [formatActions(inline)]),
            UIMenu(options: [.displayInline, .displayAsPalette], children: [formatActions(MarkdownAction.headings)]),
            formatActions([.paragraph, .quote]), lists, formatActions([.link, .wikilink]), insert
        ])
        control.showsMenuAsPrimaryAction = true
        return control
    }

    func action(_ tool: MarkdownTool, _ label: String, image: UIImage? = nil) -> UIAction {
        let result = UIAction(title: label, image: image) { [weak self] _ in self?.onCommand?(tool) }
        if case .apply(let item, _) = tool {
            result.image = item.suggestionIcon
            if active.contains(item) { result.state = .on }
        }
        return result
    }

    func menu(
        _ icon: String, _ key: String, _ items: [MarkdownAction], extra: [UIMenuElement] = []
    ) -> UIButton {
        let control = button(icon, tr("editor.formatting." + key))
        control.formats = items
        control.menu = UIMenu(children: [formatActions(items)] + extra)
        control.showsMenuAsPrimaryAction = true
        return control
    }

    // The buttons outlive the selection. Resolve checkmarks at menu presentation.
    func formatActions(_ items: [MarkdownAction]) -> UIDeferredMenuElement {
        UIDeferredMenuElement.uncached { [weak self] complete in
            guard let self else { complete([]); return }
            complete(items.map { self.action(.apply($0), $0.label) })
        }
    }

    func button(_ icon: String, _ label: String, _ tool: MarkdownTool? = nil) -> FormattingButton {
        let control = FormattingButton(type: .system)
        control.accessibilityLabel = label
        control.titleLabel?.font = UIFont(name: "Phosphor", size: 23)
        control.setTitle(Phosphor.glyph(icon), for: .normal)
        control.setTitleColor(.label, for: .normal)
        if let tool {
            let tap = UIAction { [weak self] _ in self?.onCommand?(tool) }
            control.addAction(tap, for: .touchUpInside)
        }
        if case .apply(let item, _) = tool { control.formats = [item] }
        control.widthAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        control.heightAnchor.constraint(equalToConstant: 44).isActive = true
        return control
    }
}

private extension MarkdownAccessory {
    func insertMenu() -> UIButton {
        let control = button(sourceMode ? "plus" : "paperclip", tr("editor.formatting.insert"))
        control.menu = UIMenu(children: insertActions())
        control.showsMenuAsPrimaryAction = true
        return control
    }

    func insertActions() -> [UIMenuElement] {
        let blocks: [MarkdownAction] = [.table, .codeBlock, .mathBlock, .mermaid, .whiteboard, .divider]
        return [attachmentMenu(), formatActions([.wikilink]), formatActions(blocks)]
    }

    func attachmentMenu() -> UIMenuElement {
        let title = tr("editor.formatting.attachment")
        let icon = UIImage.phosphor("paperclip")
        let pick = action(.attachment, title, image: icon)
        guard !catalog.media.isEmpty else { return pick }
        let files = UIDeferredMenuElement.uncached { [weak self] complete in
            guard let self, let input = self.host else { complete([]); return }
            let selection = input.selectedRange
            let snapshot = input.text ?? ""
            let items = self.catalog.media.map { media in
                media.menuItem { [weak self, weak input] in
                    guard let self, let input, self.host === input, input.isEditable, input.markedTextRange == nil,
                          input.selectedRange == selection, input.text.utf8.elementsEqual(snapshot.utf8),
                          self.catalog.allowsInsertion(of: media) else { return }
                    self.onCommand?(.complete(MarkdownEdit(selection, media.markdown)))
                }
            }
            complete(items)
        }
        return UIMenu(title: title, image: icon, children: [pick, files])
    }
}

final class FormattingButton: UIButton {
    var formats: [MarkdownAction] = []

    func highlightStyles(_ active: Set<MarkdownAction>) {
        let selected = !active.isDisjoint(with: formats)
        guard accessibilityTraits.contains(.selected) != selected else { return }
        if selected {
            accessibilityTraits.insert(.selected)
        } else {
            accessibilityTraits.remove(.selected)
        }
        backgroundColor = selected ? tintColor.withAlphaComponent(0.13) : .clear
        setTitleColor(selected ? .tintColor : .label, for: .normal)
        layer.cornerRadius = 11
    }
}
