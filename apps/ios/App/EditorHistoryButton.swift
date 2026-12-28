import Combine
import SwiftUI

/// Observe the active text view from the screen. A menu can cache its
/// content before typing starts and offers no reliable button lifecycle.
@MainActor
struct EditorHistory: Equatable {
    let canUndo: Bool
    let canRedo: Bool

    init(_ manager: UndoManager? = nil) {
        canUndo = manager?.canUndo == true
        canRedo = manager?.canRedo == true
    }

    static let changes = NotificationCenter.default.publisher(for: .NSUndoManagerDidCloseUndoGroup)
        .merge(with: NotificationCenter.default.publisher(for: .NSUndoManagerDidUndoChange),
               NotificationCenter.default.publisher(for: .NSUndoManagerDidRedoChange),
               NotificationCenter.default.publisher(for: UITextView.textDidChangeNotification))
        .receive(on: RunLoop.main)
}

struct EditorHistoryButton: View {
    let tools: NoteEditorTools
    let redo: Bool
    let enabled: Bool
    var inMenu = false

    var body: some View {
        Button { tools.editor?.command(redo ? .redo : .undo) } label: {
            let icon = redo ? "arrow-u-up-right" : "arrow-u-up-left"
            if inMenu {
                Label(tr(redo ? "command.note.redo" : "command.note.undo"), phosphor: icon)
            } else {
                PhosphorMark(icon).frame(minWidth: 44, minHeight: 44)
            }
        }
        .disabled(!enabled)
        .accessibilityLabel(tr(redo ? "command.note.redo" : "command.note.undo"))
        .accessibilityIdentifier(redo ? "note.redo" : "note.undo")
    }
}
