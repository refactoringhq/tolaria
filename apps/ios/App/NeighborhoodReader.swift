import SwiftUI

struct NeighborhoodReader<Content: View>: View {
    private struct Target: Equatable {
        let path: String
        let alias: String?
        let scope: NeighborhoodRequest.Scope
    }

    @Environment(Workspace.self) private var model
    @State private var snapshot: NeighborhoodSnapshot?
    @State private var cached: (target: Target, value: Neighborhood)?
    let path: String
    var scope: NeighborhoodRequest.Scope = .full
    @ViewBuilder let content: (Neighborhood?) -> Content

    var body: some View {
        let alias = model.active?.alias
        let target = Target(path: path, alias: alias, scope: scope)
        let request = NeighborhoodRequest(path: path, alias: alias,
                                          revision: model.libraryRevision, scope: scope)
        let displayed = snapshot?.matching(request) ?? (cached?.target == target ? cached?.value : nil)
        content(displayed)
            .task(id: request) {
                let library = model.library
                let result = try? await ReaderWork.run { try request.resolve(in: library) }
                guard let result, !Task.isCancelled else { return }
                snapshot = result
                if let value = result.matching(request) {
                    cached = (target, value)
                } else if cached?.target == target {
                    cached = nil
                }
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
