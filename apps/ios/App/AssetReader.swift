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
    }
}

private struct AssetSnapshot: Sendable {
    let vaultID: String
    let file: PreparedFile
    var image: CGImage?
    var text: String?
    var sheet = false
    var draft: DraftBuffer?

    init(asset: AssetReference, vault: Vault) throws {
        vaultID = vault.id
        file = try PreparedFile(asset: asset, root: vault.root)
        try Task.checkCancellation()
        if asset.kind == .image {
            image = AssetImage.thumbnail(file, maxDimension: 4096)
        } else if asset.kind == .text {
            let bytes = try file.textBytes()
            guard !bytes.contains(0), let raw = String(data: bytes, encoding: .utf8) else { return }
            draft = asset.draft(data: bytes)
            let note = Note(path: asset.path, source: raw, modified: .distantPast)
            sheet = note.displaysAsSheet
            text = sheet ? note.body : raw
        }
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
                FileRetry { revision += 1 }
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
        .sheet(isPresented: $editing) {
            if let draft = content?.draft, let vault = model.active {
                AssetTextEditor(draft: draft, vaultID: vault.id) {
                    revision += 1
                }
            }
        }
        .task(id: ReadRequest(vault: model.active?.id, path: asset.path, revision: revision)) {
            await load()
        }
    }

    private struct ReadRequest: Equatable {
        let vault: String?
        let path: String
        let revision: Int
    }

    @ViewBuilder private func preview(_ snapshot: AssetSnapshot) -> some View {
        if let text = snapshot.text {
            VStack(spacing: 0) {
                if snapshot.sheet { SheetExplanation() }
                LiteralText(text: text)
            }
        } else if let image = snapshot.image {
            LocalPicture(image: image, label: asset.name, rotation: rotation).id(rotation)
        } else if asset.kind == .pdf {
            LocalPDF(file: snapshot.file)
        } else {
            UnsupportedFile()
        }
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        if let content {
            ToolbarItemGroup(placement: .topBarTrailing) {
                FileExportActions(file: content.file)
                Menu {
                    if content.draft != nil {
                        Button(tr("menu.edit"), systemImage: "pencil") { editing = true }
                            .disabled(model.busy || model.syncing)
                            .accessibilityIdentifier("file.edit")
                    }
                    if content.image != nil {
                        Button(tr("mobile.native.rotateClockwise"), systemImage: "rotate.right") {
                            rotation.turnClockwise()
                        }
                        .accessibilityIdentifier("file.rotate")
                    }
                    Button(tr("mobile.native.openIn"), systemImage: "arrow.up.forward.app") {
                        files.open(content.file)
                    }
                    .accessibilityIdentifier("file.openIn")
                    Button(tr("filePreview.copyDeepLink"), systemImage: "link") {
                        model.copyLink(path: asset.path)
                    }
                    .accessibilityIdentifier("file.copyLink")
                    Button(tr("editor.toolbar.copyFilePath"), systemImage: "doc.on.doc") {
                        UIPasteboard.general.string = asset.path
                    }
                    Button(tr("mobile.native.showInFiles"), systemImage: "folder") {
                        files.reveal(asset.folder, in: model)
                    }
                    .accessibilityIdentifier("file.reveal")
                    if !asset.metadata {
                        Button(tr("mobile.native.moveFile"), systemImage: "folder.badge.plus") {
                            moving = .move(asset.path, preview: content.file)
                        }
                        .disabled(model.busy || model.syncing)
                        .accessibilityIdentifier("file.move")
                    }
                    Button(tr("menu.view.commandPalette"), systemImage: "command") { commands = true }
                        .accessibilityIdentifier("file.commands")
                    if !asset.metadata {
                        Button(tr("mobile.native.deleteFile"), systemImage: "trash", role: .destructive) {
                            deleting = true
                        }
                        .disabled(model.busy || model.syncing)
                        .accessibilityIdentifier("file.delete")
                    }
                } label: { Label(tr("editor.toolbar.moreActions"), systemImage: "ellipsis") }
                .accessibilityIdentifier("file.actions")
            }
        }
    }

    private var fileCommands: [PaletteCommand] {
        guard let content else { return [] }
        var result = [
            PaletteCommand("mobile.native.openIn", "arrow.up.forward.app", "menu.file") {
                files.open(content.file)
            },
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
    let draft: DraftBuffer
    let format: LiteralFileFormat
    let vaultID: String
    let saved: () -> Void
    @State private var text: String
    @State private var discarding = false
    @State private var search = LiteralSearch()
    @State private var commands = false
    @State private var failure = false

    private var name: String { (draft.path as NSString).lastPathComponent }
    private var dirty: Bool { !text.utf8.elementsEqual(format.text.utf8) }

    init(draft: DraftBuffer, vaultID: String, saved: @escaping () -> Void) {
        self.draft = draft
        self.vaultID = vaultID
        self.saved = saved
        format = LiteralFileFormat(draft.text)
        _text = State(initialValue: format.text)
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                if failure { Text(tr("mobile.vaults.saveFailed")).foregroundStyle(.red).padding() }
                LiteralInput(text: $text, search: search)
                    .padding(.horizontal, 12)
                    .disabled(model.busy)
                    .accessibilityIdentifier("file.editor")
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
        .interactiveDismissDisabled(dirty || model.busy)
        .onAppear { model.saveAsset = save }
        .onDisappear { model.saveAsset = nil }
    }

    private var canSave: Bool {
        dirty && !model.busy && !model.syncing && vaultID == model.active?.id
    }

    private var textCommands: [PaletteCommand] {
        var result = [
            PaletteCommand("command.note.findInNote", "magnifyingglass", "menu.edit") { search.find(replace: false) },
            PaletteCommand("command.note.replaceInNote", "arrow.triangle.2.circlepath", "menu.edit") {
                search.find(replace: true)
            }
        ]
        if canSave { result.append(PaletteCommand("common.save", "checkmark", "menu.file", handler: save)) }
        return result
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            Menu {
                Button(tr("command.note.findInNote"), systemImage: "magnifyingglass") { search.find(replace: false) }
                    .keyboardShortcut("f")
                Button(tr("command.note.replaceInNote"), systemImage: "arrow.triangle.2.circlepath") {
                    search.find(replace: true)
                }
                .keyboardShortcut("f", modifiers: [.command, .option])
                .accessibilityIdentifier("file.replace")
                Button(tr("menu.view.commandPalette"), systemImage: "command") { commands = true }
            } label: { Label(tr("editor.toolbar.moreActions"), systemImage: "ellipsis") }
            .accessibilityIdentifier("file.edit.actions")
        }
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel")) {
                if dirty { discarding = true } else { dismiss() }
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

    private func save() {
        guard model.active?.id == vaultID, !model.busy, !model.syncing else { return }
        let input = search.input
        if input?.markedTextRange != nil { input?.unmarkText() }
        guard input?.markedTextRange == nil else { failure = true; return }
        var snapshot = draft
        snapshot.text = format.source(input?.text ?? text)
        guard let write = snapshot.prepare() else { return }
        model.perform {
            guard model.active?.id == vaultID, model.assets.contains(write.path) else {
                failure = true
                return
            }
            do {
                try await model.applyOperation {
                    .literal(path: write.path, before: write.expected, after: write.content)
                }
                saved()
                dismiss()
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

    func updateUIView(_ uiView: UITextView, context: Context) {
        uiView.isEditable = context.environment.isEnabled
    }

    final class Coordinator: NSObject, UITextViewDelegate {
        let text: Binding<String>

        init(text: Binding<String>) { self.text = text }

        func textViewDidChange(_ textView: UITextView) {
            text.wrappedValue = textView.text
        }
    }
}
