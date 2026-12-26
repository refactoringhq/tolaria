import Foundation

struct NeighborhoodRequest: Equatable, Sendable {
    let path: String
    let alias: String?
    let revision: UUID

    func resolve(in library: Library) throws -> NeighborhoodSnapshot {
        try Task.checkCancellation()
        let result = library[path].map { library.neighborhood(for: $0, workspaceAlias: alias) }
        try Task.checkCancellation()
        return NeighborhoodSnapshot(request: self, result: result)
    }
}

/// A previous search can finish after a note switch, vault rename or sync.
struct NeighborhoodSnapshot: Sendable {
    fileprivate let request: NeighborhoodRequest
    fileprivate let result: Neighborhood?

    func matching(_ current: NeighborhoodRequest) -> Neighborhood? {
        current == request ? result : nil
    }
}
