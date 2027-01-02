import SwiftUI

struct FileActionPanel: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let action: FileAction
    var matchingTitle: String?
    @State private var name = ""
    @State private var filename: NoteFilename?
    @State private var selectedParent: String?
    @State private var inventory: FolderInventory?
    @State private var contents: FolderContents?
    @State private var vault: Vault?
    @State private var prepared = false
    @State private var reviewed: FolderReview?
    @State private var linkedNotes: Int?

    var body: some View {
        Form {
            switch action {
            case .move:
                MoveDestinations(action: action, select: execute)
            case .createFolder:
                folderEntry("sidebar.folder.name")
            case .rename(_, true):
                folderEntry("sidebar.folder.newName")
            case .rename(_, false):
                entry("noteList.rename.nameLabel")
                matchTitle
            }
        }
        .onAppear {
            guard !prepared else { return }
            prepared = true
            vault = model.active
            guard case .rename(let path, let directory) = action else { return }
            if directory { name = action.filename; return }
            name = action.filename
            filename = model.filename(for: path)
        }
        .task(id: review) { await updateReview(review) }
        .releaseNoteKeyboard(model.editor)
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(action.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button(tr("common.cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
            }
            if let confirmation {
                ToolbarItem(placement: .confirmationAction) {
                    Button(tr(confirmation)) { execute(trimmed) }
                        .disabled(!valid)
                        .accessibilityIdentifier("file.confirmName")
                }
            }
        }
        .disabled(model.busy)
        .interactiveDismissDisabled(model.busy)
        .presentationDetents(detents)
        .alert(tr("status.sync.error"), isPresented: showError) {
            model.errorButtons
        } message: { Text(tr(model.failed ?? "")) }
    }

    @ViewBuilder private var matchTitle: some View {
        if let filename, let matchingTitle, let path = filename.fromTitle(matchingTitle).destination {
            let proposed = (path as NSString).lastPathComponent
            Button { execute(proposed) } label: {
                VStack(alignment: .leading, spacing: 4) {
                    Text(tr("editor.filename.renameToTitle"))
                    Text(verbatim: proposed).font(.footnote).foregroundStyle(.secondary)
                }
            }
            .disabled(model.editor?.note.path != filename.path || model.syncing)
            .accessibilityIdentifier("inspector.filename.match")
        }
    }

    private var detents: Set<PresentationDetent> {
        if case .rename(_, false) = action { return [.medium] }
        return [.medium, .large]
    }

    private var showError: Binding<Bool> {
        Binding(get: { model.failed != nil }, set: { if !$0 { model.failed = nil } })
    }

    private var confirmation: String? {
        switch action {
        case .createFolder: "common.create"
        case .rename: "noteList.rename.confirm"
        case .move: nil
        }
    }

    private var trimmed: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var parent: String { selectedParent ?? action.folder }
    private var source: String? {
        guard case .rename(let path, true) = action else { return nil }
        return path
    }

    private var unchanged: Bool { source != nil && trimmed == action.filename && parent == action.folder }
    private var destination: String? { inventory?.destination(parent: parent, name: trimmed, moving: source) }

    private var error: String? {
        if let filename { return filename.validate(trimmed).errorKey }
        guard !trimmed.isEmpty, !unchanged else { return nil }
        guard VaultOperationCatalog.validFolderName(trimmed) else { return "mobile.native.invalidFolderName" }
        guard let inventory, model.active == vault, inventory.allows(parent, moving: source) else {
            return "mobile.sync.stale"
        }
        return destination == nil ? "workspace.action.nameAlreadyExists" : nil
    }

    private var valid: Bool {
        guard !trimmed.isEmpty, !unchanged, error == nil else { return false }
        return source == nil || (review != nil && reviewed == review && linkedNotes != nil)
    }

    private var review: FolderReview? {
        guard let source, let destination, vault == model.active else { return nil }
        return FolderReview(move: FolderMoveImpact(source: source, destination: destination),
                            notes: model.libraryRevision, assets: model.assetRevision)
    }

    private func updateReview(_ request: FolderReview?) async {
        guard !Task.isCancelled else { return }
        reviewed = nil
        linkedNotes = nil
        guard let request else { return }
        let count = try? await request.count(in: model.library, assets: model.assets, alias: vault?.alias)
        guard !Task.isCancelled, request == review else { return }
        linkedNotes = count
        reviewed = request
    }

    @ViewBuilder private var linkSummary: some View {
        if let review {
            LabeledContent(tr("mobile.native.linkedNotes")) {
                if reviewed != review {
                    ProgressView()
                } else if let linkedNotes {
                    Text(linkedNotes.formatted()).monospacedDigit()
                } else {
                    Text(tr("mobile.native.historyConflict")).foregroundStyle(.secondary)
                }
            }
            .accessibilityIdentifier("folder.linkedNotes")
        }
    }

    @ViewBuilder private func folderEntry(_ key: String) -> some View {
        entry(key)
            .onChange(of: model.libraryRevision, initial: true) { loadNames() }
            .onChange(of: model.assetRevision) { loadNames() }
            .onChange(of: model.folders) { loadNames() }
        if let inventory {
            Section {
                NavigationLink {
                    FolderLocations(inventory: inventory, source: source, current: parent) { selectedParent = $0 }
                } label: {
                    LabeledContent(tr("mobile.properties.folder")) {
                        Text(verbatim: parent.isEmpty ? vault?.label ?? tr("menu.vault") : parent)
                            .lineLimit(2).truncationMode(.middle)
                    }
                }
                .accessibilityIdentifier("folder.parent")
            } footer: {
                if let contents { Text(contents.summary) }
            }
        }
        if let destination {
            Section(tr("mobile.native.preview")) {
                Label {
                    Text(verbatim: destination).textSelection(.enabled).accessibilityIdentifier("folder.destination")
                } icon: { PhosphorMark("folder", size: 21).foregroundStyle(.blue) }
                .accessibilityElement(children: .contain)
                linkSummary
            }
        }
    }

    private func loadNames() {
        let index = model.folderInventory
        inventory = index
        contents = source.map(index.contents(of:))
    }

    private func submitFolder() {
        guard let vault, let destination, valid else { return }
        let proposal = FolderProposal(source: source, contents: contents, vault: vault,
                                      parent: parent, name: trimmed, destination: destination, review: reviewed)
        model.execute({ try proposal.operation(in: model) }, completion: { dismiss() })
    }

    private func entry(_ key: String) -> some View {
        Section {
            if case .rename(_, false) = action {
                if filename != nil {
                    FilenameInput(name: $name) {
                        if valid && !model.busy { execute(trimmed) }
                    }
                }
            } else {
                TextField(tr(key), text: $name)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                    .accessibilityIdentifier("file.name")
            }
        } footer: {
            if let error { Text(tr(error)).font(.footnote).foregroundStyle(.red) }
        }
    }

    private func execute(_ input: String) {
        if var filename {
            filename.value = input
            model.rename(filename) { dismiss() }
        } else if case .move(let path, let destination, nil) = action.operation(input),
                  case .move = action {
            model.relocateNote(path, to: destination) { dismiss() }
        } else if case .move = action {
            model.execute({ action.operation(input) }, completion: { dismiss() })
        } else {
            submitFolder()
        }
    }
}

/// Both presentations offer the same paths. Disk validation still runs when the move is submitted.
struct MoveDestinations: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    let action: FileAction
    var inline = false
    let select: (String) -> Void

    var body: some View {
        let occupied = conflicts
        if inline && model.folders.count <= 24 && !textSize.isAccessibilitySize {
            PropertyFlow(stacked: false) {
                choices(occupied, compact: true)
            }
            .padding(.bottom, 12)
        } else {
            choices(occupied, compact: false)
        }
    }

    private var conflicts: Set<String> {
        let name = action.filename.lowercased()
        let paths = model.library.notes.map(\.path) + model.assets + model.folders
        return Set(paths.compactMap { path -> String? in
            let candidate = (path as NSString).lastPathComponent.lowercased()
            let sameNote = name.isMarkdownPath && candidate.isMarkdownPath && name.stem == candidate.stem
            guard sameNote || name == candidate else { return nil }
            return (path as NSString).deletingLastPathComponent.lowercased()
        })
    }

    @ViewBuilder private func choices(_ occupied: Set<String>, compact: Bool) -> some View {
        destination("", name: model.active?.label ?? tr("menu.vault"), occupied: occupied, compact: compact)
        ForEach(model.folders, id: \.self) { path in
            destination(path, name: path, occupied: occupied, compact: compact)
        }
    }

    private func destination(_ path: String, name: String, occupied: Set<String>, compact: Bool) -> some View {
        let current = path == action.folder
        let conflict = !current && occupied.contains(path.lowercased())
        let protected = protectedDestination(path)
        let label = FolderChoice(name: name, root: path.isEmpty, current: current,
                                 occupied: conflict, protected: protected, compact: compact)
        return Button { select(path) } label: { label }
            .buttonStyle(FolderPressStyle())
            .accessibilityLabel(Text(verbatim: label.spokenName))
            .accessibilityIdentifier("move.destination." + path)
            .accessibilityAddTraits(current ? .isSelected : [])
            .disabled(current || conflict || protected)
    }

    private func protectedDestination(_ folder: String) -> Bool {
        guard case .move(_, .some) = action, !folder.isEmpty else { return false }
        return AssetReference(folder + "/" + action.filename)?.metadata != false
    }
}

struct FolderChoice: View {
    let name: String
    let root: Bool
    let current: Bool
    let occupied: Bool
    let protected: Bool
    let compact: Bool

    private var message: String { tr("workspace.action.nameAlreadyExists") }
    var spokenName: String { occupied ? name + ". " + message : name }

    var body: some View {
        HStack(spacing: compact ? 6 : 10) {
            PhosphorMark(root ? "tray" : "folder", size: 20)
            location
            if !compact { Spacer(minLength: 0) }
            if current { PhosphorMark("check", size: 18) }
        }
        .font(compact ? .subheadline : .body)
        .foregroundStyle(ink)
        .padding(.horizontal, compact ? 12 : 0)
        .padding(.vertical, occupied ? 6 : 0)
        .frame(minHeight: 44)
        .background(fill, in: RoundedRectangle(cornerRadius: 22))
        .contentShape(Rectangle())
    }

    private var location: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: name)
                .fontWeight(current ? .semibold : .regular)
                .lineLimit(compact ? 2 : nil)
                .truncationMode(.middle)
            if occupied { Text(message).font(.caption) }
        }
        .multilineTextAlignment(.leading)
    }

    private var ink: Color {
        if current { return .blue }
        return occupied || protected ? .primary.opacity(0.67) : .primary
    }

    private var fill: Color {
        guard compact else { return .clear }
        return current ? Color.blue.opacity(0.11) : Color(uiColor: .tertiarySystemFill)
    }
}

/// Keep the selected check and the reason a folder is unavailable readable even when disabled.
private struct FolderPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.opacity(configuration.isPressed ? 0.62 : 1)
    }
}

struct NoteLocationActions: View {
    @Environment(Workspace.self) private var model
    let note: Note

    var body: some View {
        Button(tr("noteList.rename.title"), phosphor: "pencil") {
            model.fileAction = .rename(note.path, folder: false)
        }
        Button(tr("editor.filename.renameToTitle"), phosphor: "text-aa") {
            model.renameToTitle(note)
        }
        .accessibilityIdentifier("editor-filename-title")
        Button(tr("command.note.moveToFolder"), phosphor: "folder") {
            model.fileAction = .move(note.path)
        }
    }
}
