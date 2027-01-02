import UIKit

private extension BlockMenu {
    static func localizedChoices(_ query: String) -> [MarkdownChoice] {
        choices(query, label: { $0.label }, commandLabel: { $0.label }, displayTitle: { $0.blockTitle })
    }
}

extension MarkdownAccessory {
    func focusTarget(in input: MarkdownTextInput, editing: Bool, switchMode: Bool) -> BlockMenu.Focus {
        if switchMode { closeBlocks() }
        guard let context = blockPanel?.context else { return editing ? .editor : .none }
        let target = context.focus(in: input.text, selection: input.selectedRange, editing: editing)
        if target != .filter { closeBlocks() }
        return target
    }

    func showTypedBlocks(_ match: MarkdownCompletion, in input: MarkdownTextInput) {
        guard match != blockQuery else { return }
        blockQuery = match
        let panel = blockPanel ?? presentBlocks(in: input, context: nil)
        let choices = BlockMenu.localizedChoices(match.query)
        panel.onChoose = { [weak self] option in
            guard let self, let input = self.host, input.isFirstResponder, input.isEditable,
                  self.blockQuery == match, input.markedTextRange == nil else { return }
            if let action = option.action, action.createsSourceBlock {
                self.suspend()
                self.onCommand?(.apply(action, replacing: match))
                return
            }
            guard let picker = MarkdownPicker(match: match, options: choices),
                  let edit = picker.accept(option, in: input.text, selection: input.selectedRange) else { return }
            self.suspend()
            self.onCommand?(.complete(edit, timestamp: option.action?.timestamp, command: option.command))
        }
        let hadSelection = panel.hasSelection
        panel.show(choices, query: match.query)
        if hadSelection != panel.hasSelection { input.setNeedsUpdateOfKeyCommands() }
        panel.place(in: input)
    }

    /// Keep a typed slash tied to its source query. A toolbar invocation instead
    /// opens a filter on the current selection, without making a temporary edit.
    func openBlocks() {
        if blockPanel != nil { closeBlocks(restore: true); return }
        guard !sourceMode, let input = host, input.window != nil, input.isFirstResponder, input.isEditable,
              input.markedTextRange == nil, let context = BlockMenu(input.text, input.selectedRange) else { return }
        let panel = presentBlocks(in: input, context: context)
        panel.onFilter = { [weak input, weak panel] query in
            guard let input, let panel else { return }
            let options = BlockMenu.localizedChoices(query)
            panel.show(options, query: query)
            panel.place(in: input)
        }
        panel.onChoose = { [weak self] choice in
            guard let self else { return }
            self.closeBlocks(restore: true)
            self.onBlock?(choice, context)
        }
        panel.onFilter?("")
        panel.focus()
    }

    private func presentBlocks(in input: MarkdownTextInput, context: BlockMenu?) -> EditorBlockPicker {
        let panel = EditorBlockPicker(context: context)
        panel.onClose = { [weak self] restore in
            self?.closeBlocks(restore: restore)
            if !restore { self?.onFilterDismiss?() }
        }
        blockPanel = panel
        input.superview?.addSubview(panel)
        input.setNeedsUpdateOfKeyCommands()
        if UIAccessibility.isVoiceOverRunning {
            UIAccessibility.post(notification: .layoutChanged, argument: panel)
        }
        return panel
    }

    func closeBlocks(restore: Bool = false) {
        guard let panel = blockPanel else { return }
        if restore, let blockQuery { hiddenMatch = blockQuery }
        blockPanel = nil
        blockQuery = nil
        panel.onClose = nil
        panel.endEditing(true)
        panel.removeFromSuperview()
        host?.setNeedsUpdateOfKeyCommands()
        guard restore, panel.context != nil else { return }
        // A refresh can race a tap. Restore focus at the current selection, never an old offset.
        guard let input = host, input.beginEditing(at: input.selectedRange) else {
            onFilterDismiss?()
            return
        }
    }
}
