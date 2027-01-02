import SwiftUI

struct AssetReader: View {
    @Environment(\.dismiss) private var dismiss
    let asset: AssetReference

    var body: some View {
        NavigationStack {
            AssetDetail(asset: asset, close: { dismiss() })
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(tr("common.done")) { dismiss() }
                    }
                }
        }
        .presentationDetents(asset.kind == .image ? [.fraction(0.65), .large] : [.large])
        .presentationContentInteraction(asset.kind == .image ? .scrolls : .automatic)
    }
}

struct AssetDetail: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var files = NativeFileActions()
    @State private var moving: FileAction?
    @State private var rotation = PreviewRotation.upright
    @State private var content: AssetSnapshot?
    @State private var failure = false
    @State private var revision = 0
    @State private var editing = false
    @State private var cell = CSVAddress.first
    @State private var commands = false
    @State private var deleting = false
    @State private var removalFailed = false
    let asset: AssetReference
    var close: (() -> Void)?

    var body: some View {
        Group {
            if let content {
                preview(content).id(content.file.url)
            } else if failure {
                FileRetry(retry: refreshPreview)
            } else {
                ProgressView()
            }
        }
        .navigationTitle(asset.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { actions }
        .nativeFileActions(files)
        .modifier(FilePalette(presented: $commands, commands: fileCommands))
        .confirmationDialog(asset.name, isPresented: $deleting, titleVisibility: .visible) {
            Button(tr("mobile.native.deleteFile"), role: .destructive, action: remove)
                .accessibilityIdentifier("file.confirmDelete")
        }
        .alert(tr("mobile.vaults.saveFailed"), isPresented: $removalFailed) {
            Button(tr("common.done"), role: .cancel) {}
        }
        .sheet(item: $moving, onDismiss: finishMove) { action in
            NavigationStack { FileActionPanel(action: action) }
        }
        .sheet(isPresented: $editing, onDismiss: refreshPreview) {
            if let content, let draft = content.draft {
                AssetTextEditor(draft: draft, vaultID: content.vaultID, csv: content.csv, cell: cell)
            }
        }
        .task(id: ReadRequest(vault: model.active?.id, path: asset.path, revision: revision)) {
            await load()
            guard asset.kind == .image, !Task.isCancelled, failure || content != nil else { return }
            model.state.telemetry.capture(.preview(.image, opened: content?.image != nil))
        }
    }

    private struct ReadRequest: Equatable {
        let vault: String?
        let path: String
        let revision: Int
    }

    @ViewBuilder private func preview(_ snapshot: AssetSnapshot) -> some View {
        if let csv = snapshot.csv {
            CSVGrid(grid: csv, selected: $cell, pending: .constant(false), edit: { editing = true })
        } else if let text = snapshot.text {
            VStack(spacing: 0) {
                if snapshot.sheet { SheetExplanation() }
                LiteralText(text: text)
            }
        } else if asset.kind == .image {
            PicturePreview(snapshot: snapshot, asset: asset, rotation: rotation, retry: refreshPreview).id(rotation)
        } else if asset.kind == .pdf {
            LocalPDF(file: snapshot.file)
        } else {
            UnsupportedFile()
        }
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        if let content {
            ToolbarItemGroup(placement: .topBarTrailing) {
                FileExportActions(file: content.file, showShare: content.image == nil)
                Menu {
                    if content.draft != nil {
                        Button(tr("menu.edit"), phosphor: "pencil") { editing = true }
                            .disabled(model.busy || model.syncing)
                            .accessibilityIdentifier("file.edit")
                    }
                    if content.image != nil {
                        Button(tr("mobile.native.rotateClockwise"), phosphor: "arrow-clockwise") {
                            rotation.turnClockwise()
                        }
                        .accessibilityIdentifier("file.rotate")
                    }
                    Button(tr("mobile.native.openIn"), phosphor: "arrow-square-out") {
                        files.open(content.file)
                    }
                    .accessibilityIdentifier("file.openIn")
                    Button(tr("filePreview.copyDeepLink"), phosphor: "link") {
                        model.copyLink(path: asset.path)
                    }
                    .accessibilityIdentifier("file.copyLink")
                    Button(tr("editor.toolbar.copyFilePath"), phosphor: "copy") {
                        UIPasteboard.general.string = asset.path
                    }
                    Button(tr("mobile.native.showInFiles"), phosphor: "folder") {
                        files.reveal(asset.folder, in: model)
                    }
                    .accessibilityIdentifier("file.reveal")
                    if !asset.metadata {
                        Button(tr("mobile.native.moveFile"), phosphor: "folder-plus") {
                            moving = .move(asset.path, preview: content.file)
                        }
                        .disabled(model.busy || model.syncing)
                        .accessibilityIdentifier("file.move")
                        Button(tr("mobile.native.deleteFile"), phosphor: "trash", role: .destructive) {
                            deleting = true
                        }
                        .disabled(model.busy || model.syncing)
                        .accessibilityIdentifier("file.delete")
                    }
                } label: { Label(tr("editor.toolbar.moreActions"), phosphor: "dots-three") }
                .accessibilityIdentifier("file.actions")
            }
        }
    }

    private var fileCommands: [PaletteCommand] {
        guard let content else { return [] }
        var result = [
            PaletteCommand("mobile.native.openIn", "arrow.up.forward.app", "menu.file") { files.open(content.file) },
            PaletteCommand("filePreview.copyDeepLink", "link", "menu.file") { model.copyLink(path: asset.path) },
            PaletteCommand("editor.toolbar.copyFilePath", "doc.on.doc", "menu.file") {
                UIPasteboard.general.string = asset.path
            },
            PaletteCommand("mobile.native.showInFiles", "folder", "menu.file",
                           keywords: ["editor.toolbar.revealFile"]) { files.reveal(asset.folder, in: model) }
        ]
        if content.image != nil {
            result.append(PaletteCommand("mobile.native.rotateClockwise", "rotate.right") { rotation.turnClockwise() })
        }
        guard !asset.metadata, !model.busy, !model.syncing else { return result }
        if content.draft != nil {
            result.append(PaletteCommand("menu.edit", "pencil", "menu.file") { editing = true })
        }
        result.append(PaletteCommand("mobile.native.moveFile", "folder.badge.plus", "menu.file") {
            moving = .move(asset.path, preview: content.file)
        })
        result.append(PaletteCommand("mobile.native.deleteFile", "trash", "menu.file") { deleting = true })
        return result
    }

    private func remove() {
        guard let content, !model.busy, !model.syncing else { return }
        model.perform {
            do {
                try await model.applyOperation {
                    guard content.vaultID == model.active?.id else { throw WorkspaceFileError.externalChange }
                    return .delete(path: asset.path, preview: content.file)
                }
                model.state.telemetry.capture(.fileDeleted)
                finishMove()
            } catch {
                removalFailed = true
            }
        }
    }

    private func finishMove() {
        guard !model.assets.contains(asset.path) else { return }
        if let close { close() } else { dismiss() }
    }

    private func refreshPreview() { revision += 1 }

    private func load() async {
        content = nil
        failure = false
        guard let vault = model.active, model.assets.contains(asset.path) else {
            failure = true
            return
        }
        do {
            let snapshot = try await ReaderWork.run { [asset] in try AssetSnapshot(asset: asset, vault: vault) }
            guard model.active?.id == vault.id else { return }
            if snapshot.csv?.raw(cell) == nil { cell = .first }
            content = snapshot
        } catch is CancellationError {
            return
        } catch {
            failure = true
        }
    }
}

private struct AssetTextEditor: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var writer: LiteralFileWriter
    let vaultID: String
    @State private var text: String
    @State private var csv: CSVDocument?
    @State private var cell: CSVAddress
    @State private var pending = false
    @State private var discarding = false
    @State private var search = LiteralSearch()
    @State private var commands = false
    @State private var failure = false

    private var name: String { (writer.path as NSString).lastPathComponent }
    private var dirty: Bool { !text.utf8.elementsEqual(writer.savedText.utf8) }

    init(draft: DraftBuffer, vaultID: String, csv: CSVDocument?, cell: CSVAddress) {
        _csv = State(initialValue: csv)
        _cell = State(initialValue: cell)
        let writer = LiteralFileWriter(draft)
        self.vaultID = vaultID
        _writer = State(initialValue: writer)
        _text = State(initialValue: writer.savedText)
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                if failure { Text(tr("mobile.vaults.saveFailed")).foregroundStyle(.red).padding() }
                if let csv {
                    CSVGrid(grid: csv, selected: $cell, pending: $pending, update: {
                        self.csv = $0
                        text = $0.source
                    })
                } else {
                    LiteralInput(text: $text, search: search)
                        .padding(.horizontal, 12)
                        .accessibilityIdentifier("file.editor")
                }
            }
            .navigationTitle(name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { actions }
            .confirmationDialog(tr("noteList.changes.discardChanges"), isPresented: $discarding) {
                Button(tr("noteList.changes.discard"), role: .destructive) { dismiss() }
            } message: {
                Text(tr("noteList.changes.discardDescription").replacingOccurrences(of: "{file}", with: name))
            }
        }
        .modifier(FilePalette(presented: $commands, commands: textCommands))
        .interactiveDismissDisabled(dirty || pending || model.busy)
        .onAppear { model.saveAsset = { save(dismissing: false) } }
        .onDisappear { model.saveAsset = nil }
    }

    private var canSave: Bool {
        dirty && !pending && !model.busy && !model.syncing && vaultID == model.active?.id
    }

    private var textCommands: [PaletteCommand] {
        var result = [
            PaletteCommand("command.note.findInNote", "magnifyingglass", "menu.edit") { search.find(replace: false) },
            PaletteCommand("command.note.replaceInNote", "arrow.triangle.2.circlepath", "menu.edit") {
                search.find(replace: true)
            }
        ]
        if csv != nil { result = [] }
        if canSave { result.append(PaletteCommand("common.save", "checkmark", "menu.file", handler: save)) }
        return result
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            if csv == nil {
                searchMenu
            } else {
                Button(tr("editor.toolbar.rawOpen"), phosphor: "code") { csv = nil }
                    .disabled(pending || model.busy)
                    .accessibilityIdentifier("file.csv.raw")
            }
        }
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel")) {
                if dirty || pending { discarding = true } else { dismiss() }
            }
            .disabled(model.busy)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(tr("common.save"), action: save)
                .keyboardShortcut("s")
                .disabled(!canSave)
                .accessibilityIdentifier("file.save")
        }
    }

    private var searchMenu: some View {
        Menu {
            Button(tr("command.note.findInNote"), phosphor: "magnifying-glass") { search.find(replace: false) }
                .keyboardShortcut("f")
            Button(tr("command.note.replaceInNote"), phosphor: "arrows-clockwise") {
                search.find(replace: true)
            }
            .keyboardShortcut("f", modifiers: [.command, .option])
            .accessibilityIdentifier("file.replace")
        } label: { Label(tr("editor.toolbar.moreActions"), phosphor: "dots-three") }
        .accessibilityIdentifier("file.edit.actions")
    }

    private func didSave() {
        if csv != nil { model.state.telemetry.capture(.csvEdited) }
        failure = false
    }

    private func save() { save(dismissing: true) }

    private func save(dismissing: Bool) {
        guard !pending, model.active?.id == vaultID, !model.syncing else { return }
        let input = search.input
        if input?.markedTextRange != nil { input?.unmarkText() }
        guard input?.markedTextRange == nil else { failure = true; return }
        let submitted = input?.text ?? text
        writer.request(submitted)
        guard !model.busy, !submitted.utf8.elementsEqual(writer.savedText.utf8) else { return }
        model.perform {
            do {
                try await writer.flush { write in
                    guard model.active?.id == vaultID, model.assets.contains(write.path) else {
                        throw WorkspaceFileError.externalChange
                    }
                    try await model.applyOperation {
                        .literal(path: write.path, before: write.expected, after: write.content)
                    }
                }
                didSave()
                // A background write must preserve focus. Keep any edits made during a write.
                if dismissing, !dirty, !pending, input?.markedTextRange == nil,
                   (input?.text ?? text).utf8.elementsEqual(submitted.utf8) { dismiss() }
            } catch {
                failure = true
            }
        }
    }
}

private struct LiteralInput: UIViewRepresentable {
    @Binding var text: String
    let search: LiteralSearch

    func makeCoordinator() -> Coordinator { Coordinator(text: $text) }

    func makeUIView(context: Context) -> UITextView {
        let view = UITextView()
        view.isFindInteractionEnabled = true
        search.input = view
        view.autocorrectionType = .no
        view.autocapitalizationType = .none
        view.smartDashesType = .no
        view.smartQuotesType = .no
        view.smartInsertDeleteType = .no
        view.spellCheckingType = .no
        view.keyboardDismissMode = .interactive
        view.adjustsFontForContentSizeCategory = true
        let face = UIFont.monospacedSystemFont(ofSize: 16, weight: .regular)
        view.font = UIFontMetrics(forTextStyle: .body).scaledFont(for: face)
        view.text = text
        view.delegate = context.coordinator
        DispatchQueue.main.async { [weak view] in
            if view?.window != nil { view?.becomeFirstResponder() }
        }
        return view
    }

    func updateUIView(_ uiView: UITextView, context: Context) {}

    final class Coordinator: NSObject, UITextViewDelegate {
        let text: Binding<String>

        init(text: Binding<String>) { self.text = text }

        func textViewDidChange(_ textView: UITextView) {
            text.wrappedValue = textView.text
        }
    }
}
