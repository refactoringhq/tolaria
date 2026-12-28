import UIKit

extension MarkdownAccessory {
    /// Resolve against the live caret each time More opens. A delayed command
    /// must never replace a table after the editor or its selection changed.
    func tableCommands() -> UIMenuElement {
        UIDeferredMenuElement.uncached { [weak self] complete in
            guard let self, let input = self.host, let editing = ActiveTable(input) else {
                complete([])
                return
            }
            let options = editing.operations.map { operation in
                let icon = UIImage.phosphor(operation.symbol)
                let flags: UIMenuElement.Attributes = operation.removal ? .destructive : []
                let title = operation.title
                return UIAction(title: title, image: icon, attributes: flags) { [weak self, weak input] _ in
                    guard let self, let input, input === self.host,
                          let change = editing.change(operation, in: input) else { return }
                    self.onCommand?(.complete(change))
                }
            }
            complete([UIMenu(title: MarkdownAction.table.label, options: .displayInline, children: options)])
        }
    }
}

@MainActor
private struct ActiveTable {
    private let blocks: MarkdownBlocks
    private let table: MarkdownTable
    private let selection: NSRange
    private let cell: MarkdownTable.Position

    init?(_ input: MarkdownTextInput) {
        let selection = input.selectedRange
        guard Self.available(input), selection.length == 0 else { return nil }
        let blocks = MarkdownBlocks(input.text)
        let selected = blocks.tables.first { ($0.range.location...NSMaxRange($0.range)).contains(selection.location) }
        guard let table = selected else { return nil }
        self.blocks = blocks
        self.table = table
        self.selection = selection
        cell = table.position(at: selection.location)
    }

    private static func available(_ input: MarkdownTextInput) -> Bool {
        guard input.isEditable, input.isFirstResponder, input.markedTextRange == nil else { return false }
        return input.formulas.items.contains { $0.key.block == .table && $0.contains(input.selectedRange) }
    }

    var operations: [TableOperation] {
        let supported: [TableOperation] = [.insertBelow, .insertRight, .removeRow, .removeColumn]
        let available = TableOperation.available(for: cell, in: table)
        return supported.filter(available.contains)
    }

    func change(_ operation: TableOperation, in input: MarkdownTextInput) -> MarkdownEdit? {
        guard Self.available(input), input.selectedRange == selection else { return nil }
        var result = table
        let target = operation.perform(on: &result, at: cell)
        guard let edit = blocks.edit(result, in: input.text),
              let updated = MarkdownBlocks(edit.replacement).tables.first,
              updated.rowCount == result.rowCount, updated.columnCount == result.columnCount,
              updated.range.length == edit.replacement.utf16.count else { return nil }
        let index = target.row * updated.columnCount + target.column
        let ranges = updated.contentRanges
        guard ranges.indices.contains(index) else { return nil }
        return MarkdownEdit(edit.range, edit.replacement, selecting: ranges[index])
    }
}
