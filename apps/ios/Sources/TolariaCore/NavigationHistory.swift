import Foundation

enum CollectionScope: Hashable {
    case inbox
    case all
    case favorites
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

/// Navigation retains small in-memory coordinates, never a document or its undo stack.
struct NotePosition {
    struct Anchor {
        let index: Int
        let length: Int
        let distance: CGFloat
    }

    struct Landmark: Equatable {
        let line: Int
        let frame: CGRect
        let viewport: CGSize
    }

    private let signature: Int
    var landmark: Landmark?
    var raw = false
    var reading = false
    var readingOffset: CGFloat = 0
    var readingLine: Int?
    var selection = NSRange(location: 0, length: 0)
    var offset: CGFloat
    var anchor: Anchor?

    init(text: String, offset: CGFloat = 0) {
        signature = Self.fingerprint(text)
        self.offset = offset
    }

    func matches(_ text: String) -> Bool { signature == Self.fingerprint(text) }

    private static func fingerprint(_ text: String) -> Int {
        var hasher = Hasher()
        Data(text.utf8).withUnsafeBytes { hasher.combine(bytes: $0) }
        return hasher.finalize()
    }
}

struct NavigationHistory {
    struct Visit {
        var id = UUID()
        var location: Location
        var linked = false
        var position: NotePosition?

        func updating(_ transform: (Location) -> Location?) -> Visit? {
            guard let updated = transform(location) else { return nil }
            return Visit(id: id, location: updated, linked: linked, position: position)
        }
    }

    private var past = [Visit]()
    private var future = [Visit]()
    private var active: Visit?
    var current: Location? { active?.location }
    var position: NotePosition? { active?.position }
    var canGoBack: Bool { !past.isEmpty }
    var canGoForward: Bool { !future.isEmpty }
    var previousNote: String? { past.last?.location.path }
    var nextNote: String? { future.last?.location.path }
    var hasLinkedRoute: Bool { active?.linked == true || future.last?.linked == true }

    /// Compact navigation stacks only the notes reached by following a link.
    var linkedSources: [Visit] {
        guard active?.linked == true else { return [] }
        var result = [Visit]()
        for visit in past.reversed() {
            guard visit.location.path != nil else { break }
            result.append(visit)
            if !visit.linked { break }
        }
        return result.reversed()
    }

    func destination(backward: Bool, steps: Int) -> UUID? {
        let visits = backward ? past : future
        guard steps > 0, steps <= visits.count else { return nil }
        return visits[visits.count - steps].id
    }

    func distance(to id: UUID, backward: Bool) -> Int? {
        let visits = backward ? past : future
        return visits.lastIndex(where: { $0.id == id }).map { visits.count - $0 }
    }

    func available(in library: Library) -> Self {
        var result = self
        let paths = (past + future).compactMap(\.location.path)
        let missing = Set(paths.filter { $0 != current?.path && library[$0] == nil })
        if !missing.isEmpty { result.reconcile(moved: [:], deleted: missing) }
        return result
    }

    mutating func remember(_ position: NotePosition, for path: String) {
        if current?.path == path { active?.position = position }
    }

    mutating func reconcile(moved: [String: String], deleted: Set<String>) {
        let changes = LocationChanges(moved: moved, deleted: deleted)
        update(changes.applying)
    }

    mutating func relabel(_ replacements: [CollectionScope: CollectionScope]) {
        guard !replacements.isEmpty else { return }
        update { location in
            guard let scope = replacements[location.scope] else { return location }
            return Location(scope: scope, path: location.path, archived: location.archived && scope != .all)
        }
    }

    private mutating func update(_ transform: (Location) -> Location?) {
        // A removed root ends a chain. A removed intermediate note can be skipped.
        var connected = true
        func revise(_ visit: Visit) -> Visit? {
            guard var revised = visit.updating(transform) else {
                connected = connected && visit.linked
                return nil
            }
            revised.linked = connected && visit.linked
            connected = true
            return revised
        }
        past = past.compactMap(revise)
        active = active.flatMap(revise)
        future = future.reversed().compactMap(revise).reversed()
    }

    /// Following a removal in the split view isn't a new navigation action.
    mutating func replaceCurrent(with location: Location) {
        if current != location { active = Visit(location: location) }
        if past.last?.location == location { past.removeLast() }
        if future.last?.location == location { future.removeLast() }
    }

    mutating func visit(_ location: Location, linked: Bool = false) {
        guard current != location else { return }
        if let active { past.append(active) }
        if past.count > 100 { past.removeFirst() }
        future.removeAll()
        active = Visit(location: location, linked: linked)
    }

    mutating func back(steps: Int = 1) -> Location? {
        guard steps > 0, steps <= past.count else { return nil }
        for _ in 0..<steps {
            if let active { future.append(active) }
            active = past.removeLast()
        }
        return current
    }

    mutating func forward() -> Location? {
        guard let visit = future.popLast() else { return nil }
        if let active { past.append(active) }
        active = visit
        return current
    }
}

struct NoteLink: Equatable {
    let vault: String
    let path: String
    let fragment: String?
    var sourceSession: UUID?

    init?(vault: String, path: String, fragment: String? = nil) {
        guard !vault.isEmpty, vault.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" }),
              path.split(separator: "/", omittingEmptySubsequences: false).allSatisfy(Self.safe) else { return nil }
        self.vault = vault.lowercased()
        self.path = path
        self.fragment = fragment?.isEmpty == false ? fragment : nil
    }

    init?(url: URL) {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.scheme?.lowercased() == "tolaria", let host = parts.host,
              parts.user == nil, parts.password == nil, parts.port == nil,
              parts.percentEncodedPath.hasPrefix("/"),
              !parts.percentEncodedPath.lowercased().contains("%2f") else { return nil }
        self.init(vault: host, path: String(parts.path.dropFirst()), fragment: parts.fragment)
    }

    var url: URL? {
        var parts = URLComponents()
        parts.scheme = "tolaria"
        parts.host = vault
        parts.path = "/" + path
        parts.fragment = fragment
        return parts.url
    }

    private static func safe(_ segment: Substring) -> Bool {
        !segment.isEmpty && segment != "." && segment != ".." && !segment.contains("\\") && !segment.contains("\0")
    }
}
