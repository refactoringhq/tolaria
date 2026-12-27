import Combine
import SwiftUI

struct EditorHistoryButton: View {
    let tools: NoteEditorTools
    let redo: Bool
    @State private var enabled = false

    var body: some View {
        Button { tools.editor?.command(redo ? .redo : .undo) } label: {
            PhosphorMark(redo ? "arrow-u-up-right" : "arrow-u-up-left")
                .foregroundStyle(enabled ? Color.primary : Color.secondary)
                .toolbarHitArea()
        }
        .disabled(!enabled)
        .accessibilityLabel(tr(redo ? "command.note.redo" : "command.note.undo"))
        .accessibilityIdentifier(redo ? "note.redo" : "note.undo")
        .onAppear(perform: refresh)
        .onReceive(NotificationCenter.default.publisher(for: .NSUndoManagerDidCloseUndoGroup)
            .merge(with: NotificationCenter.default.publisher(for: .NSUndoManagerDidUndoChange),
                   NotificationCenter.default.publisher(for: .NSUndoManagerDidRedoChange),
                   NotificationCenter.default.publisher(for: UITextView.textDidChangeNotification))
            .receive(on: RunLoop.main)) { _ in refresh() }
    }

    private func refresh() {
        let manager = tools.editor?.input?.undoManager
        enabled = (redo ? manager?.canRedo : manager?.canUndo) == true
    }
}
