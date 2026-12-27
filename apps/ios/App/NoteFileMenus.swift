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
        Menu(tr("menu.file"), phosphor: "file") {
            Button(tr("command.note.saveNote"), phosphor: "check") { model.perform {} }
            NoteLocationActions(note: editor.note)
            Divider()
            Button(tr("editor.toolbar.copyFilePath"), phosphor: "copy") {
                UIPasteboard.general.string = editor.note.path
            }
            Button(tr("mobile.native.showInFiles"), phosphor: "folder") {
                files.reveal((editor.note.path as NSString).deletingLastPathComponent, in: model)
            }
            .accessibilityIdentifier("note.reveal")
        }
        .accessibilityIdentifier("note.file")
    }

    private var shareMenu: some View {
        Menu(tr("sharing.share.button"), phosphor: "export") {
            Button(tr("filePreview.copyDeepLink"), phosphor: "link") { model.copyLink(editor.note) }
            NoteExportActions(editor: editor, export: $editor.export)
            Button(tr("mobile.native.openIn"), phosphor: "arrow-square-out") {
                files.open(editor, in: model)
            }
            .accessibilityIdentifier("note.openIn")
        }
        .accessibilityIdentifier("note.share")
    }
}
