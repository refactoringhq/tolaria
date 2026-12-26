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
    let file: PreparedFile
    var image: CGImage?
    var text: String?
    var sheet = false
    var draft: DraftBuffer?

    init(asset: AssetReference, root: URL) throws {
        file = try PreparedFile(asset: asset, root: root)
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
                        Button(tr("command.note.moveToFolder"), systemImage: "folder.badge.plus") {
                            moving = .move(asset.path)
                        }
                        .disabled(model.busy || model.syncing)
                        .accessibilityIdentifier("file.move")
                    }
                } label: { Label(tr("editor.toolbar.moreActions"), systemImage: "ellipsis") }
                .accessibilityIdentifier("file.actions")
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
            let root = vault.root
            let snapshot = try await ReaderWork.run { [asset] in try AssetSnapshot(asset: asset, root: root) }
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
                LiteralInput(text: $text)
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
        .interactiveDismissDisabled(dirty || model.busy)
        .onAppear { model.saveAsset = { if dirty { save() } } }
        .onDisappear { model.saveAsset = nil }
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel")) {
                if dirty { discarding = true } else { dismiss() }
            }
            .disabled(model.busy)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(tr("common.save"), action: save)
                .disabled(!dirty || model.busy || model.syncing || vaultID != model.active?.id)
                .accessibilityIdentifier("file.save")
        }
    }

    private func save() {
        guard model.active?.id == vaultID, !model.busy, !model.syncing else { return }
        var snapshot = draft
        snapshot.text = format.source(text)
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

    func makeCoordinator() -> Coordinator { Coordinator(text: $text) }

    func makeUIView(context: Context) -> UITextView {
        let view = UITextView()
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
