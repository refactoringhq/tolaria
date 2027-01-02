import SwiftUI

struct TabletListTracking: ViewModifier {
    @Environment(Workspace.self) private var model
    let tablet: Bool
    @Binding var query: String
    let sortByTitle: Bool

    private var selection: TabletListSelection {
        TabletListSelection(query: query, sortByTitle: sortByTitle)
    }

    func body(content: Content) -> some View {
        content
            .onChange(of: selection, initial: true) {
                model.listRequests.listOrder = selection
                model.tabletList = tablet ? selection : nil
            }
            .onChange(of: tablet) { model.tabletList = tablet ? selection : nil }
            .onDisappear { if tablet { model.tabletList = nil } }
            .onChange(of: model.collectionChoice) { if tablet { query = "" } }
    }
}

extension Workspace {
    /// A preview tap, creation or incoming link already owns the destination.
    /// Only fill an untouched split view once, when the live vault is ready.
    func openInitialTabletNote() {
        guard !browsingTrash, active != nil, startupFailure == nil, failed == nil, !busy,
              editor == nil, presented == nil, incoming == nil, !listRequests.hasPendingNavigation,
              let first = firstRow(TabletListSelection(query: "", sortByTitle: false)) else { return }
        perform("mobile.editor.readFailed", reading: NoteReadRequest()) { [self] in
            try await read(first, linked: false)
            history.replaceCurrent(with: Location(scope: scope, path: first.path, archived: showArchived))
        }
    }

    func selectCollection(_ destination: CollectionScope, archived: Bool) async throws {
        guard tabletList != nil else {
            // Pop the detail and replace the list in one navigation transaction.
            // Clearing the editor first can strand the phone on an empty detail.
            withAnimation {
                revealCollection(destination, archived: archived)
                presented = nil
                editor = nil
                pages = [.list]
                history.visit(Location(scope: destination, path: nil, archived: archived))
            }
            return
        }
        revealCollection(destination, archived: archived)
        presented = nil
        try await selectCollectionStart()
        history.visit(Location(scope: scope, path: selected?.path, archived: archived))
    }

    private func selectCollectionStart() async throws {
        guard let first = firstCollectionNote else {
            editor = nil
            withAnimation { pages = [.list] }
            return
        }
        editor?.inspector = false
        do {
            try await read(first, linked: false)
        } catch {
            if selected?.path != first.path {
                editor = nil
                pages = [.list]
            }
            throw error
        }
    }

    /// The new collection clears inline search. Match its order immediately,
    /// before SwiftUI updates the filter and selection.
    private var firstCollectionNote: Note? {
        guard let tabletList, readRequest != nil else { return nil }
        let customSort = !(selectedType?.definition?.sort ?? "").isEmpty
        let alphabetical = tabletList.sortByTitle && currentView == nil && !customSort
        return firstRow(TabletListSelection(query: "", sortByTitle: alphabetical))
    }

    func revealNewNote(_ note: Note) {
        guard let tabletList else { return }
        if let collection = tabletList.collection(for: note, in: scope, rows: rows) {
            revealCollection(collection, archived: collection == scope && showArchived)
        }
        tabletReveal = note.path
    }

    private func firstRow(_ selection: TabletListSelection) -> Note? {
        selection.first(in: listRows, library: library, preferences: listPreferences, display: displayedFields)
    }
}
