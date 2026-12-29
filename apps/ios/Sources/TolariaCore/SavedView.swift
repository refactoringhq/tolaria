import Foundation
import Yams

struct SavedView: Identifiable, Sendable {
    let path: String
    let order: Int
    let source: String
    let draft: ViewDraft
    let board: KanbanLayout?

    let warnings: [BaseWarning]
    var editable: Bool { Self.supports(path) }

    var id: String { path }
    var name: String { draft.name }
    var sort: String { draft.sort }

    init(path: String, source: String) throws {
        let data = try ViewMap(source)
        let stem = ((path as NSString).lastPathComponent as NSString).deletingPathExtension
        warnings = []
        self.path = path
        self.source = source
        order = data.text("order").flatMap(Int.init) ?? .max
        draft = try ViewDraft(data, fallback: stem.replacingOccurrences(of: "-", with: " ").capitalized)
        board = KanbanLayout(data["presentation"])
    }

    static func read(from files: [VaultFile]) -> [SavedView] {
        files.compactMap { file in
            if let base = file.baseView { return base }
            guard supports(file.path), let source = file.source else { return nil }
            return try? SavedView(path: file.path, source: source)
        }.sorted(by: precedes)
    }

    static func sameFiles(_ current: [SavedView], _ refreshed: [SavedView]) -> Bool {
        guard current.count == refreshed.count else { return false }
        return zip(current, refreshed).allSatisfy {
            $0.path == $1.path && $0.source.utf8.elementsEqual($1.source.utf8)
        }
    }

    static func supports(_ path: String) -> Bool {
        let parts = path.split(separator: "/", omittingEmptySubsequences: false)
        let folder = parts.dropLast().joined(separator: "/")
        let suffix = (path as NSString).pathExtension.lowercased()
        return ["views", ".laputa/views"].contains(folder) && ["yml", "yaml"].contains(suffix)
    }

    static func precedes(_ left: SavedView, _ right: SavedView) -> Bool {
        if left.editable != right.editable { return left.editable }
        if left.order != right.order { return left.order < right.order }
        let lhs = (left.path as NSString).lastPathComponent
        let rhs = (right.path as NSString).lastPathComponent
        if lhs == rhs { return left.path < right.path }
        return lhs.localizedCompare(rhs) == .orderedAscending
    }

    func matching(in library: Library) -> [Note] {
        let now = Date()
        return library.notes.filter { !$0.archived && draft.filters.matches($0, now: now) }
    }

    func count(in library: Library) -> Int {
        let now = Date()
        return library.notes.reduce(0) { total, note in
            total + (!note.archived && draft.filters.matches(note, now: now) ? 1 : 0)
        }
    }

    func rows(in library: Library) -> [Note] {
        ViewSort(sort).ordered(matching(in: library))
    }
}

struct ViewDraft: Equatable, Sendable {
    var name = ""
    var icon = ""
    var color = ""
    var sort = "modified:desc"
    var display: [String] = []
    var filters = RuleGroup()

    var valid: Bool {
        !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && filters.valid
    }
}

extension ViewDraft {
    init(_ data: ViewMap, fallback: String) throws {
        let label = data.text("name")?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        name = label.isEmpty ? fallback : label
        icon = data.text("icon") ?? ""
        color = data.text("color") ?? ""
        sort = data.text("sort") ?? "modified:desc"
        display = data.list("listPropertiesDisplay")
        if let root = data["filters"] {
            filters = try RuleGroup.parse(root)
        }
    }
}

struct ViewSort {
    static let builtIns = ["modified", "created", "title", "status"]
    private static let statuses = ["active", "paused", "done", "finished"]
    var field: String
    var descending: Bool

    init(_ raw: String) {
        let parts = raw.split(separator: ":")
        let explicit = parts.last == "asc" || parts.last == "desc"
        let key = explicit ? parts.dropLast().joined(separator: ":") : raw
        field = key.isEmpty ? "modified" : key
        descending = explicit ? parts.last == "desc" : ["created", "modified"].contains(field)
    }

    var raw: String { field + (descending ? ":desc" : ":asc") }

    func ordered(_ eligible: [Note]) -> [Note] {
        if field == "modified" { return descending ? eligible : eligible.reversed() }
        let pairs = eligible.map { (note: $0, key: SortKey(sortKey($0))) }
        return pairs.sorted { left, right in
            left.key.precedes(right.key, descending: descending)
        }.map(\.note)
    }

    private func sortKey(_ note: Note) -> String {
        switch field {
        case "status": String(Self.statuses.firstIndex(of: note.status.folded) ?? 999)
        case "created": createdValue(note)
        case "title": note.title
        default: note.property(property)?.items?.joined(separator: ", ") ?? ""
        }
    }

    private var property: String { field.hasPrefix("property:") ? String(field.dropFirst(9)) : field }

    private func createdValue(_ note: Note) -> String {
        String((note.created ?? note.modified).timeIntervalSince1970)
    }
}

private struct SortKey {
    let text: String
    let numeric: Double?

    init(_ text: String) {
        self.text = text
        if let number = Double(text), number.isFinite {
            numeric = number
        } else if text.count >= 10, text.first?.isNumber == true {
            // The shared sorter interprets bare ISO dates at UTC midnight. Filters use local days.
            let sortable = text.utf8.count == 10 && text.contains("-") ? text + "T00:00:00Z" : text
            numeric = ViewDate.parse(sortable, now: .distantPast)?.timeIntervalSince1970
        } else {
            numeric = nil
        }
    }

    func precedes(_ other: SortKey, descending: Bool) -> Bool {
        if text.isEmpty || other.text.isEmpty { return !text.isEmpty }
        if let numeric, let right = other.numeric { return descending ? numeric > right : numeric < right }
        return text.localizedCompare(other.text) == (descending ? .orderedDescending : .orderedAscending)
    }
}

extension Note {
    func value(for key: String) -> String {
        switch key.folded {
        case "title": title
        case "type", "isa": type
        case "status": status
        case "tags": tags.joined(separator: ", ")
        default: metadataValue(key)
        }
    }

    private func metadataValue(_ key: String) -> String {
        switch key.folded {
        case "filename": (path as NSString).lastPathComponent
        case "favorite": String(favorite)
        case "archived": String(archived)
        case "body": snippet
        default: property(key)?.items?.joined(separator: ", ") ?? ""
        }
    }
}
