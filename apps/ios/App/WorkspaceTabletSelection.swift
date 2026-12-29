import SwiftUI

struct TabletListTracking: ViewModifier {
    @Environment(Workspace.self) private var model
    let tablet: Bool
    @Binding var query: String
    let sortByTitle: Bool

    private var selection: TabletListSelection? {
        tablet ? TabletListSelection(query: query, sortByTitle: sortByTitle) : nil
    }

    func body(content: Content) -> some View {
        content
            .onChange(of: selection, initial: true) { model.tabletList = selection }
            .onDisappear { if tablet { model.tabletList = nil } }
            .onChange(of: model.collectionChoice) { if tablet { query = "" } }
    }
}

extension Workspace {
    /// A preview tap, creation or incoming link already owns the destination.
    /// Only fill an untouched split view once, when the live vault is ready.
    func openInitialTabletNote() {
        guard active != nil, startupFailure == nil, failed == nil, !busy,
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

    /// The completed write has refreshed the library. Don't displace a different
    /// selection, a live composition or a newer user request during that refresh.
    func followOrganization(_ edit: FlagEdit) async {
        guard edit.key == "_organized", edit.enabled, let disk, let tabletList, canAdvance(edit) else { return }
        let session = editor?.id
        let candidate = firstRow(tabletList)
        var next: Note?
        if let candidate { next = try? await ListNoteReadback(candidate).readback(on: disk) }
        guard canAdvance(edit), editor?.id == session, self.tabletList == tabletList,
              firstRow(tabletList)?.path == candidate?.path else { return }
        if let next {
            display(EditorSession(note: next, disk: disk), reveal: false)
        } else {
            editor = nil
            pages = [.list]
        }
        tabletReveal = next?.path
        history.replaceCurrent(with: Location(scope: scope, path: next?.path))
    }

    private func firstRow(_ selection: TabletListSelection) -> Note? {
        selection.first(in: listRows, library: library, preferences: listPreferences, display: displayedFields)
    }

    private func canAdvance(_ edit: FlagEdit) -> Bool {
        guard scope == .inbox, selected?.path == edit.note.path, selected?.organized == true else { return false }
        return !listRequests.hasPendingNavigation && editor?.hasLiveInput != true
    }
}
