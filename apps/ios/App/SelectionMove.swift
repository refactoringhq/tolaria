import SwiftUI

/// Keep the tapped revisions while the picker is open. The write queue still
/// flushes the editor and validates these bytes before moving any file.
struct SelectionMove: Identifiable {
    let id = UUID()
    let vault: Vault
    let folders: [String]
    let currentFolder: String?
    let choices: NoteMoveChoices
    private let target: ListAdmission

    @MainActor init?(_ request: ListAdmission, in model: Workspace) {
        guard let vault = model.active, request.vault == vault.id,
              let target = request.capturingDraft(in: model) else { return nil }
        self.vault = vault
        self.target = target
        folders = model.folders
        let paths = model.library.notes.map(\.path) + model.assets + folders
        choices = NoteMoveChoices(target: target, occupied: Set(paths))
        let parents = Set(target.notes.map { ($0.path as NSString).deletingLastPathComponent })
        currentFolder = parents.count == 1 ? parents.first : nil
    }

    @MainActor func batch(to folder: String, in model: Workspace, selected: [String]) -> NoteBatchMove? {
        guard vault == model.active, choices.allows(folder),
              folder.isEmpty || model.folders.contains(folder),
              Set(selected) == Set(target.notes.map(\.path)) else { return nil }
        return NoteBatchMove(target: target, folder: folder)
    }
}

struct SelectionMoveButton: View {
    @Environment(Workspace.self) private var model
    let request: ListAdmission
    @Binding var moving: SelectionMove?

    var body: some View {
        Button {
            guard model.canApplySelection else { return }
            moving = SelectionMove(request, in: model)
        } label: {
            HStack(spacing: 9) {
                PhosphorMark("folder", size: 20)
                Text(tr("mobile.native.moveToFolder")).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                PhosphorMark("caret-down", size: 15).foregroundStyle(.secondary)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 4)
            .frame(maxWidth: .infinity, minHeight: 44)
            .contentShape(Capsule())
        }
        .buttonStyle(.borderless)
        .librarySurface()
        .disabled(!model.canApplySelection)
        .accessibilityIdentifier("selection.move")
    }
}

struct SelectionMovePresentation: ViewModifier {
    @Environment(Workspace.self) private var model
    @Binding var moving: SelectionMove?
    let selected: () -> [String]
    let finish: @MainActor () -> Void
    @State private var choice: (SelectionMove, String)?

    func body(content: Content) -> some View {
        content.sheet(item: $moving, onDismiss: submit) { move in
            SelectionMovePanel(move: move) { path in
                choice = (move, path)
                moving = nil
            }
            .workspaceSheet()
        }
    }

    /// Dismiss first so failures, retry and draft recovery belong to the
    /// workspace. Swiping the picker away never submits a write.
    private func submit() {
        guard let (move, path) = choice else { return }
        choice = nil
        guard model.canApplySelection, move.vault == model.active else { return }
        guard let batch = move.batch(to: path, in: model, selected: selected()) else {
            model.failed = "mobile.sync.stale"
            return
        }
        model.schedule(ListWrite(edit: .moveNotes(batch), completion: finish))
    }
}

private struct SelectionMovePanel: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let move: SelectionMove
    let choose: (String) -> Void
    @State private var search = ""

    var body: some View {
        NavigationStack {
            List {
                row("", name: move.vault.label)
                ForEach(filtered, id: \.self) { path in row(path, name: path) }
            }
            .disabled(!model.canApplySelection)
            .searchable(text: $search)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(tr("mobile.native.moveToFolder"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("common.cancel")) { dismiss() }
                        .keyboardShortcut(.cancelAction)
                        .accessibilityIdentifier("selection.cancelMove")
                }
            }
        }
        .releaseNoteKeyboard(model.editor)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }

    private var filtered: [String] {
        search.isEmpty ? move.folders : move.folders.filter { $0.localizedStandardContains(search) }
    }

    private func row(_ path: String, name: String) -> some View {
        let current = move.currentFolder == path
        let allowed = move.choices.allows(path)
        let label = FolderChoice(name: name, root: path.isEmpty, current: current,
                                 occupied: !current && !allowed, protected: false, compact: false)
        return Button { choose(path) } label: { label }
            .buttonStyle(.plain)
            .disabled(!allowed)
            .accessibilityLabel(Text(verbatim: label.spokenName))
            .accessibilityIdentifier("selection.move.destination." + path)
            .accessibilityAddTraits(current ? .isSelected : [])
    }
}
