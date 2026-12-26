import SwiftUI

extension View {
    /// Hand off only the note's input, leaving search and form fields alone.
    /// Finish marked text before resigning the responder or changing focus.
    func releaseNoteKeyboard(_ editor: EditorSession?) -> some View {
        onAppear {
            guard let editor, editor.finishComposition() else { return }
            editor.focused = false
            editor.tools.editor?.input?.resignFirstResponder()
        }
    }
}
