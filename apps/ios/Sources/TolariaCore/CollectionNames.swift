import Foundation

/// A display name can change or become ambiguous while a collection is in
/// the Back or Forward stack. Follow its definition file across those edits.
struct CollectionNames {
    private var scopes: [String: CollectionScope] = [:]

    init(types: [TypeDefinition], views: [SavedView]) {
        for definition in types {
            scopes[definition.note.path] = .type(definition.name)
        }
        let counts = Dictionary(grouping: views, by: \.name)
        for view in views {
            let unique = counts[view.name]?.count == 1
            scopes[view.path] = view.destination(uniqueName: unique)
        }
    }

    func changes(to next: Self, moved: [String: String]) -> [CollectionScope: CollectionScope] {
        var result: [CollectionScope: CollectionScope] = [:]
        for (path, prior) in scopes {
            let updated = next.scopes[moved[path] ?? path]
            if let updated, prior != updated {
                result[prior] = updated
            } else if updated == nil, case .view = prior {
                result[prior] = .all
            }
        }
        return result
    }
}

extension SavedView {
    // File keys take precedence over names in navigation history.
    func destination(uniqueName: Bool) -> CollectionScope {
        .view(editable && uniqueName && !Self.supports(name) && !Self.isBase(name) ? name : path)
    }
}
