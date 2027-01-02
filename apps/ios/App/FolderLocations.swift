import SwiftUI

extension Workspace {
    var folderInventory: FolderInventory {
        FolderInventory(notes: library.notes.map(\.path), assets: assets, folders: folders)
    }
}

extension FolderContents {
    var summary: String {
        [tr("noteList.title.notes") + " " + notes.count.formatted(),
         tr("mobile.native.files") + " " + files.count.formatted(),
         sidebarHeading("sidebar.group.folders") + " " + folders.count.formatted()]
            .joined(separator: "  ·  ")
    }
}

struct FolderLocations: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let inventory: FolderInventory
    let source: String?
    let current: String
    let select: (String) -> Void
    @State private var search = ""

    var body: some View {
        List {
            row("", name: model.active?.label ?? tr("menu.vault"))
            ForEach(filtered, id: \.self) { path in
                row(path, name: path)
            }
        }
        .searchable(text: $search)
        .navigationTitle(tr("mobile.properties.folder"))
        .navigationBarTitleDisplayMode(.inline)
    }

    private var filtered: [String] {
        search.isEmpty ? model.folders : model.folders.filter { $0.localizedStandardContains(search) }
    }

    private func row(_ path: String, name: String) -> some View {
        let blocked = !inventory.allows(path, moving: source)
        return Button {
            select(path)
            dismiss()
        } label: {
            FolderChoice(name: name, root: path.isEmpty, current: current == path,
                         occupied: false, protected: blocked, compact: false)
        }
        .disabled(blocked)
        .accessibilityLabel(Text(verbatim: name))
        .accessibilityIdentifier("folder.parent." + path)
        .accessibilityAddTraits(current == path ? .isSelected : [])
    }
}

/// Keep the same scope from the preview to the actual mutation, including
/// the period in which the workspace may be flushing a pending edit.
struct FolderProposal {
    let source: String?
    let contents: FolderContents?
    let vault: Vault
    let parent: String
    let name: String
    let destination: String
    let review: FolderReview?

    @MainActor func operation(in model: Workspace) throws -> VaultOperation {
        guard model.active == vault else { throw WorkspaceFileError.externalChange }
        let inventory = model.folderInventory
        guard inventory.destination(parent: parent, name: name, moving: source) == destination,
              source.map(inventory.contents(of:)) == contents else { throw WorkspaceFileError.externalChange }
        if let source {
            guard let review, review.current(in: model),
                  review.move == FolderMoveImpact(source: source, destination: destination) else {
                throw WorkspaceFileError.externalChange
            }
            return .move(from: source, to: destination)
        }
        return .createFolder(path: destination)
    }
}

/// Only the current request may enable the rename button. If a draft is
/// flushed before the move, the preview must use the new source bytes.
struct FolderReview: Equatable {
    let move: FolderMoveImpact
    let notes: UUID
    let assets: UUID

    @MainActor func current(in model: Workspace) -> Bool {
        model.libraryRevision == notes && model.assetRevision == assets
    }

    nonisolated func count(in library: Library, assets: [String], alias: String?) async throws -> Int {
        try await Task.sleep(for: .milliseconds(300))
        return try move.rewrittenNotes(in: library, assets: assets, alias: alias).count
    }
}
