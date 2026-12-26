import SwiftUI

extension View {
    /// Hand off only the note's input, leaving search and form fields alone.
    /// Finish marked text before resigning the responder or changing focus.
    func releaseNoteKeyboard(_ editor: EditorSession?, when presented: Bool = true) -> some View {
        // iPad can mount the inspector before it becomes visible.
        onChange(of: presented, initial: true) { _, visible in
            guard visible, let editor, editor.finishComposition() else { return }
            editor.focused = false
            editor.tools.editor?.input?.resignFirstResponder()
        }
    }
}
