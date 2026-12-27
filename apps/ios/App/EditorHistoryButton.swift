import Combine
import SwiftUI

struct EditorHistoryButton: View {
    let tools: NoteEditorTools
    let redo: Bool
    var inMenu = false
    @State private var enabled = false

    var body: some View {
        Button { tools.editor?.command(redo ? .redo : .undo) } label: {
            let icon = redo ? "arrow-u-up-right" : "arrow-u-up-left"
            if inMenu {
                Label(tr(redo ? "command.note.redo" : "command.note.undo"), phosphor: icon)
            } else {
                PhosphorMark(icon).frame(minWidth: 44, minHeight: 44)
            }
        }
        .disabled(inMenu ? !available : !enabled)
        .accessibilityLabel(tr(redo ? "command.note.redo" : "command.note.undo"))
        .accessibilityIdentifier(redo ? "note.redo" : "note.undo")
        .onAppear(perform: refresh)
        .onReceive(NotificationCenter.default.publisher(for: .NSUndoManagerDidCloseUndoGroup)
            .merge(with: NotificationCenter.default.publisher(for: .NSUndoManagerDidUndoChange),
                   NotificationCenter.default.publisher(for: .NSUndoManagerDidRedoChange),
                   NotificationCenter.default.publisher(for: UITextView.textDidChangeNotification))
            .receive(on: RunLoop.main)) { _ in refresh() }
    }

    private func refresh() { enabled = available }

    private var available: Bool {
        let manager = tools.editor?.input?.undoManager
        return (redo ? manager?.canRedo : manager?.canUndo) == true
    }
}
