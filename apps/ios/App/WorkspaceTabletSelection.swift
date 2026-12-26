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
    func revealNewNote(_ note: Note) {
        guard let tabletList else { return }
        if let collection = tabletList.collection(for: note, in: scope, rows: rows) {
            revealCollection(collection, archived: collection == scope && showArchived)
        }
        tabletReveal = note.path
    }

    /// The completed write has refreshed the library. Don't displace a different
    /// selection, a live composition or a newer user request during that refresh.
    func followOrganization(_ edit: FlagEdit) {
        guard let tabletList, let disk, scope == .inbox, edit.key == "_organized", edit.enabled else { return }
        guard selected?.path == edit.note.path, selected?.organized == true else { return }
        guard !listRequests.hasPendingNavigation, editor?.hasLiveInput != true else { return }
        let next = tabletList.first(in: listRows, library: library, preferences: listPreferences,
                                    display: displayedFields)
        if let next {
            display(EditorSession(note: next, disk: disk), reveal: false)
        } else {
            editor = nil
            pages = [.list]
        }
        tabletReveal = next?.path
        history.replaceCurrent(with: Location(scope: scope, path: next?.path))
    }
}
