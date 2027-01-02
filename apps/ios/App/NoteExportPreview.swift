import SwiftUI
import UniformTypeIdentifiers

extension NoteExport {
    @MainActor init(editor: EditorSession, format: Format) {
        self.init(path: editor.note.path, source: editor.source, format: format)
    }
}

struct NoteExportActions: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession
    @Binding var export: NoteExport?

    var body: some View {
        Button(tr("mobile.native.copyMarkdown"), phosphor: "clipboard-text") {
            model.copyMarkdown(editor)
        }
        .accessibilityIdentifier("note.copyMarkdown")
        Button(tr("editor.toolbar.exportPdf"), phosphor: "file-text") {
            export = model.snapshotForExport(editor, format: .pdf)
        }
        .accessibilityIdentifier("note.export.pdf")
        Button(tr("sharing.share.button") + " .md", phosphor: "export") {
            export = model.snapshotForExport(editor, format: .markdown)
        }
        .accessibilityIdentifier("note.export.markdown")
    }
}

extension Workspace {
    func snapshotForExport(_ session: EditorSession, format: NoteExport.Format) -> NoteExport? {
        guard editor === session, session.finishComposition(), editor === session else { return nil }
        return NoteExport(editor: session, format: format)
    }

    func copyMarkdown(_ session: EditorSession) {
        guard let snapshot = snapshotForExport(session, format: .markdown) else { return }
        // The raw copy can contain private frontmatter. Keep it off Universal Clipboard.
        UIPasteboard.general.setItems([[UTType.utf8PlainText.identifier: snapshot.bytes]],
                                      options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(600)])
        session.markdownCopy = UUID()
        state.telemetry.capture(.editor(.copyMarkdown))
    }
}

struct MarkdownCopyNotice: View {
    let editor: EditorSession

    var body: some View {
        if let receipt = editor.markdownCopy {
            Text(tr("mobile.native.markdownCopied"))
                .font(.subheadline.weight(.medium))
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(.regularMaterial, in: Capsule())
                .padding(8)
                .allowsHitTesting(false)
                .accessibilityIdentifier("note.markdownCopied")
                .task(id: receipt) {
                    UIAccessibility.post(notification: .announcement, argument: tr("mobile.native.markdownCopied"))
                    try? await Task.sleep(for: .seconds(2))
                    if editor.markdownCopy == receipt { editor.markdownCopy = nil }
                }
        }
    }
}

struct NoteExportPreview: View {
    private struct RenderRequest: Equatable {
        let attempt: Int
        let paper: NativePDF.Paper
    }

    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var paper = NativePDF.Paper.isoA4
    @State private var openedVaultID: String?
    @State private var document: PreparedFile?
    @State private var failed = false
    @State private var attempt = 0
    let export: NoteExport

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                if export.format == .pdf {
                    Picker(tr("mobile.native.paper"), selection: $paper) {
                        Text(tr("mobile.native.paperA4")).tag(NativePDF.Paper.isoA4)
                        Text(tr("mobile.native.paperLetter")).tag(NativePDF.Paper.letter)
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(.bar)
                    .accessibilityIdentifier("export.paper")
                    Divider()
                }
                content.frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .navigationTitle(export.filename)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("common.done")) { dismiss() }
                }
                if let document {
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        FileExportActions(file: document, vaultID: openedVaultID)
                    }
                }
            }
            .onAppear { if openedVaultID == nil { openedVaultID = model.active?.id } }
            .onChange(of: model.active?.id) {
                if let openedVaultID, model.active?.id != openedVaultID { dismiss() }
            }
            .onChange(of: paper) { model.state.telemetry.capture(.pdfPaperChanged) }
            .task(id: RenderRequest(attempt: attempt, paper: paper)) { await prepare() }
        }
    }

    @ViewBuilder private var content: some View {
        if let document {
            if export.format == .pdf {
                LocalPDF(file: document)
            } else {
                LiteralText(text: String(data: export.bytes, encoding: .utf8) ?? "")
            }
        } else if failed {
            FileRetry { attempt += 1 }
        } else {
            ProgressView()
        }
    }

    private func prepare() async {
        document = nil
        failed = false
        let vault = model.active
        let assets = model.assets
        let selected = paper
        do {
            let item = try await ReaderWork.run { [export] in
                let bytes = try export.render(paper: selected, assets: assets) { asset in
                    guard let vault, !Task.isCancelled else { return nil }
                    return AssetImage.load(asset, root: vault.root)
                }
                try Task.checkCancellation()
                return try PreparedFile(name: export.filename, bytes: bytes)
            }
            guard model.active?.id == vault?.id else { return dismiss() }
            guard paper == selected else { return }
            document = item
        } catch is CancellationError {
            return
        } catch {
            if paper == selected { failed = true }
        }
    }
}

enum ReaderWork {
    static func run<Value: Sendable>(_ operation: @escaping @Sendable () throws -> Value) async throws -> Value {
        let work = Task.detached(priority: .userInitiated, operation: operation)
        return try await withTaskCancellationHandler {
            let result = try await work.value
            try Task.checkCancellation()
            return result
        } onCancel: {
            work.cancel()
        }
    }
}

struct FileExportActions: View {
    @Environment(Workspace.self) private var model
    @State private var directory: ExportFolderAccess?
    @State private var preparing = false
    @State private var saving = false
    @State private var failed = false
    let file: PreparedFile
    var vaultID: String?
    var showShare = true

    var body: some View {
        Button(tr("common.save"), phosphor: "file-arrow-down") { preparing = true }
            .accessibilityIdentifier("file.export")
            .disabled(preparing)
            .defersVaultChange(while: preparing || saving)
            .task(id: preparing) {
                guard preparing else { return }
                defer { preparing = false }
                let target = vaultID ?? model.active?.id
                let data = target.map { ExportFolderAccess.load(for: $0) } ?? Data()
                let access = try? await ReaderWork.run { ExportFolderAccess(data) }
                guard !Task.isCancelled, model.active?.id == target else { return }
                directory = access
                saving = true
            }
            .fileExporter(isPresented: $saving, document: OutgoingFile(snapshot: file),
                          contentType: contentType, defaultFilename: filename) { result in
                if case .failure(let error) = result, (error as? CocoaError)?.code != .userCancelled {
                    failed = true
                }
            }
            .fileDialogDefaultDirectory(directory?.url)
            .onChange(of: saving) { if !saving { directory = nil } }
            .alert(tr("filePreview.file"), isPresented: $failed) {
                Button(tr("pulse.retry")) { preparing = true }
                Button(tr("common.cancel"), role: .cancel) {}
            } message: { Text(tr("mobile.vaults.saveFailed")) }
        if showShare {
            ShareLink(item: file.url) {
                Label(tr("sharing.share.button"), phosphor: "export")
            }
            .accessibilityIdentifier("file.share")
        }
    }

    private var contentType: UTType { UTType(filenameExtension: file.url.pathExtension) ?? .data }
    private var filename: String {
        guard contentType.preferredFilenameExtension != nil else { return file.url.lastPathComponent }
        return file.url.deletingPathExtension().lastPathComponent
    }
}

private struct OutgoingFile: FileDocument {
    static var readableContentTypes: [UTType] { [.data] }
    private let snapshot: PreparedFile

    init(snapshot: PreparedFile) { self.snapshot = snapshot }

    init(configuration: ReadConfiguration) throws {
        throw CocoaError(.fileReadUnsupportedScheme)
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        try FileWrapper(url: snapshot.url, options: .immediate)
    }
}

struct FileRetry: View {
    let retry: () -> Void

    var body: some View {
        ContentUnavailableView {
            Label(tr("filePreview.previewUnavailable"), phosphor: "warning")
        } description: {
            Text(tr("mobile.editor.readFailed"))
        } actions: {
            Button(tr("pulse.retry"), action: retry)
                .buttonStyle(.bordered)
                .accessibilityIdentifier("file.retry")
        }
    }
}
