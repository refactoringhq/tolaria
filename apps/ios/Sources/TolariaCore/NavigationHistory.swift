import Foundation

enum CollectionScope: Hashable {
    case inbox
    case all
    case archive
    case folder(String)
    case type(String)
    case neighborhood(String)
    case view(String)
}

struct Location: Equatable {
    let scope: CollectionScope
    let path: String?
    var archived = false
}

struct NavigationHistory {
    private var past = [Location]()
    private var future = [Location]()
    private(set) var current: Location?
    var canGoBack: Bool { !past.isEmpty }
    var canGoForward: Bool { !future.isEmpty }

    var previousNote: String? { past.last?.path }
    var nextNote: String? { future.last?.path }

    mutating func reconcile(moved: [String: String], deleted: Set<String>) {
        let changes = LocationChanges(moved: moved, deleted: deleted)
        past = past.compactMap(changes.applying)
        future = future.compactMap(changes.applying)
        current = current.flatMap(changes.applying)
    }

    mutating func relabel(_ replacements: [CollectionScope: CollectionScope]) {
        guard !replacements.isEmpty else { return }
        func updated(_ location: Location) -> Location {
            guard let scope = replacements[location.scope] else { return location }
            return Location(scope: scope, path: location.path, archived: location.archived && scope != .all)
        }
        past = past.map(updated)
        future = future.map(updated)
        current = current.map(updated)
    }

    /// Following a removal in the split view isn't a new navigation action.
    mutating func replaceCurrent(with location: Location) {
        current = location
        if past.last == location { past.removeLast() }
        if future.last == location { future.removeLast() }
    }

    mutating func visit(_ location: Location) {
        guard current != location else { return }
        if let current { past.append(current) }
        if past.count > 100 { past.removeFirst() }
        future.removeAll()
        current = location
    }

    mutating func back() -> Location? {
        guard let location = past.popLast() else { return nil }
        if let current { future.append(current) }
        current = location
        return location
    }

    mutating func forward() -> Location? {
        guard let location = future.popLast() else { return nil }
        if let current { past.append(current) }
        current = location
        return location
    }
}

struct NoteLink: Equatable {
    let vault: String
    let path: String

    init?(vault: String, path: String) {
        guard !vault.isEmpty, vault.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" }),
              path.split(separator: "/", omittingEmptySubsequences: false).allSatisfy(Self.safe) else { return nil }
        self.vault = vault.lowercased()
        self.path = path
    }

    init?(url: URL) {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.scheme?.lowercased() == "tolaria", let host = parts.host,
              parts.user == nil, parts.password == nil, parts.port == nil,
              parts.percentEncodedPath.hasPrefix("/"),
              !parts.percentEncodedPath.lowercased().contains("%2f") else { return nil }
        self.init(vault: host, path: String(parts.path.dropFirst()))
    }

    var url: URL? {
        var parts = URLComponents()
        parts.scheme = "tolaria"
        parts.host = vault
        parts.path = "/" + path
        return parts.url
    }

    private static func safe(_ segment: Substring) -> Bool {
        !segment.isEmpty && segment != "." && segment != ".." && !segment.contains("\\") && !segment.contains("\0")
    }
}
