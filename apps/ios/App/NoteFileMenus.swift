import SwiftUI

struct NoteFileMenus: View {
    @Environment(Workspace.self) private var model
    @Bindable var editor: EditorSession
    private var files: NativeFileActions { editor.fileActions }

    var body: some View {
        fileMenu
        shareMenu
    }

    private var fileMenu: some View {
        Menu(tr("menu.file"), systemImage: "doc") {
            Button(tr("command.note.saveNote"), systemImage: "checkmark") { model.perform {} }
            NoteLocationActions(note: editor.note)
            Divider()
            Button(tr("editor.toolbar.copyFilePath"), systemImage: "doc.on.doc") {
                UIPasteboard.general.string = editor.note.path
            }
            Button(tr("mobile.native.showInFiles"), systemImage: "folder") {
                files.reveal((editor.note.path as NSString).deletingLastPathComponent, in: model)
            }
            .accessibilityIdentifier("note.reveal")
        }
        .accessibilityIdentifier("note.file")
    }

    private var shareMenu: some View {
        Menu(tr("sharing.share.button"), systemImage: "square.and.arrow.up") {
            Button(tr("filePreview.copyDeepLink"), systemImage: "link") { model.copyLink(editor.note) }
            NoteExportActions(editor: editor, export: $editor.export)
            Button(tr("mobile.native.openIn"), systemImage: "arrow.up.forward.app") {
                files.open(editor, in: model)
            }
            .accessibilityIdentifier("note.openIn")
        }
        .accessibilityIdentifier("note.share")
    }
}
