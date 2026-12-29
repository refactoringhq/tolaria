import SwiftUI

struct NeighborhoodReader<Content: View>: View {
    @Environment(Workspace.self) private var model
    @State private var snapshot: NeighborhoodSnapshot?
    let path: String
    var scope: NeighborhoodRequest.Scope = .full
    @ViewBuilder let content: (Neighborhood?) -> Content

    var body: some View {
        let request = NeighborhoodRequest(path: path, alias: model.active?.alias,
                                          revision: model.libraryRevision, scope: scope)
        content(snapshot?.matching(request))
            .task(id: request) {
                let library = model.library
                let result = try? await ReaderWork.run { try request.resolve(in: library) }
                if let result, !Task.isCancelled { snapshot = result }
            }
    }
}

struct NeighborhoodList<Row: View>: View {
    @Environment(Workspace.self) private var model
    let source: Note
    let query: String
    let sortByTitle: Bool
    @ViewBuilder let row: (Note) -> Row

    var body: some View {
        NeighborhoodReader(path: source.path) { result in
            List {
                if let result {
                    let filtered = result.filtered(by: query, preferences: model.listPreferences,
                                                   display: model.displayedFields)
                    NeighborhoodSections(neighborhood: filtered, sortByTitle: sortByTitle, row: row)
                } else {
                    row(source)
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
        }
        .listStyle(.plain)
    }
}
