import SwiftUI
import UniformTypeIdentifiers

/// Present from the current view, including when a file is already inside a sheet.
@MainActor @Observable
final class NativeFileActions {
    @ObservationIgnored fileprivate weak var anchor: UIView?
    fileprivate var folder: VaultFolderAccess?
    fileprivate var sharing: Outgoing?
    fileprivate var failed = false
    @ObservationIgnored private var retained: Outgoing?
    @ObservationIgnored private var interaction: UIDocumentInteractionController?

    fileprivate struct Outgoing: Identifiable {
        let file: PreparedFile
        var id: URL { file.url }
    }

    func reveal(_ path: String, in workspace: Workspace) {
        guard let vault = workspace.active else { return }
        Task {
            do {
                let access = try await ReaderWork.run { try VaultFolderAccess(root: vault.root, folder: path) }
                guard workspace.active == vault else { return }
                folder = access
            } catch {
                failed = workspace.active == vault
            }
        }
    }

    func open(_ editor: EditorSession, in workspace: Workspace) {
        guard workspace.editor === editor, editor.finishComposition() else { return }
        let export = NoteExport(editor: editor, format: .markdown)
        Task {
            do {
                let file = try await ReaderWork.run {
                    try PreparedFile(name: export.filename, bytes: export.bytes)
                }
                guard workspace.editor === editor else { return }
                open(file)
            } catch {
                failed = workspace.editor === editor
            }
        }
    }

    /// Hand off a private snapshot, never the editable vault URL. Retain the
    /// snapshot and controller together while another app accepts the document.
    func open(_ file: PreparedFile) {
        guard let anchor, anchor.window != nil else { return }
        let document = Outgoing(file: file)
        let controller = UIDocumentInteractionController(url: file.url)
        let origin = CGRect(x: anchor.bounds.midX, y: anchor.bounds.minY, width: 1, height: 1)
        if controller.presentOpenInMenu(from: origin, in: anchor, animated: true) {
            retained = document
            interaction = controller
        } else {
            sharing = document
        }
    }
}

extension View {
    func nativeFileActions(_ actions: NativeFileActions) -> some View {
        modifier(FilePresentations(actions: actions))
    }
}

private struct FilePresentations: ViewModifier {
    @Bindable var actions: NativeFileActions

    func body(content: Content) -> some View {
        content
            .background { FileAnchor(actions: actions).allowsHitTesting(false) }
            .sheet(item: $actions.folder) { FolderPicker(access: $0).workspaceSheet() }
            .sheet(item: $actions.sharing) { FileShare(file: $0.file).workspaceSheet() }
            .alert(tr("filePreview.file"), isPresented: $actions.failed) {
                Button(tr("common.done"), role: .cancel) {}
            } message: { Text(tr("mobile.editor.readFailed")) }
    }
}

private struct FileAnchor: UIViewRepresentable {
    let actions: NativeFileActions

    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        actions.anchor = view
        return view
    }

    func updateUIView(_ uiView: UIView, context: Context) {}
}

private struct FolderPicker: UIViewControllerRepresentable {
    let access: VaultFolderAccess

    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        // Browsing is intentionally read-only. Picking a location never links a new vault.
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder], asCopy: false)
        picker.directoryURL = access.url
        picker.allowsMultipleSelection = false
        return picker
    }

    func updateUIViewController(_ controller: UIDocumentPickerViewController, context: Context) {}
}

private struct FileShare: UIViewControllerRepresentable {
    let file: PreparedFile

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [file.url], applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
