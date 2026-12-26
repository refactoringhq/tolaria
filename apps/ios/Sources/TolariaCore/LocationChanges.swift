import Foundation

struct LocationChanges {
    let moved: [String: String]
    let deleted: Set<String>

    func applying(to location: Location) -> Location? {
        if let path = location.path, deleted.contains(path) { return nil }
        let path = location.path.map { moved[$0] ?? $0 }
        let scope = update(location.scope)
        return Location(scope: scope, path: path, archived: location.archived && scope != .all)
    }

    private func update(_ scope: CollectionScope) -> CollectionScope {
        switch scope {
        case .folder(let name):
            return deleted.contains(name) ? .all : .folder(moved[name] ?? name)
        case .neighborhood(let path):
            return deleted.contains(path) ? .all : .neighborhood(moved[path] ?? path)
        default:
            return scope
        }
    }
}

/// Reserve the leading edge for the system navigation controller.
struct InspectorSwipe {
    let start: CGFloat
    let width: CGFloat
    var rtl = false

    func opens(horizontal: CGFloat, vertical: CGFloat) -> Bool {
        let inset = rtl ? start : width - start
        let travel = rtl ? horizontal : -horizontal
        return (0...24).contains(inset) && travel > 48 && travel > abs(vertical) * 1.65
    }
}
