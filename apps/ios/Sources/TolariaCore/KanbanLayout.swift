import Foundation
import Yams

struct KanbanLayouts {
    private var boards = [String: KanbanLayout]()

    init(_ files: [VaultFile] = []) {
        for file in files where file.path.hasPrefix("layouts/") {
            guard let source = file.source, source.utf16.count <= 32_768,
                  let record = try? ViewMap(source), let key = record.text("collection"),
                  Self.filename(key) == file.path else { continue }
            boards[key] = KanbanLayout(record["presentation"])
        }
    }

    subscript(scope: CollectionScope) -> KanbanLayout? {
        scope.layoutKey.flatMap { boards[$0] }
    }

    private static func filename(_ key: String) -> String {
        let encoded = Data(key.utf8).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        return "layouts/\(encoded).yml"
    }
}

extension CollectionScope {
    var layoutKey: String? {
        switch self {
        case .all: "builtin:all"
        case .inbox: "builtin:inbox"
        case .archive: "builtin:archived"
        case .folder(let path): "folder:" + path
        case .type(let name): "type:" + name
        case .favorites, .view, .neighborhood: nil
        }
    }
}

struct KanbanColumn: Identifiable {
    let id: String
    let notes: [Note]
    let collapsed: Bool
}

struct KanbanLayout {
    let groupBy: String
    let properties: [String]
    private let order: [String]
    private let hidden: Set<String>
    private let collapsed: Set<String>
    private let showEmpty: Bool

    init?(_ node: Node?) {
        guard let node, let data = try? ViewMap(node), data.text("type") == "kanban" else { return nil }
        let group = data.text("groupBy") ?? ""
        groupBy = group.isEmpty ? "status" : group
        properties = data.list("properties")
        order = data.list("columnOrder")
        hidden = Set(data.list("hiddenColumns"))
        collapsed = Set(data.list("collapsedColumns"))
        showEmpty = data.flag("showEmptyColumns")
    }

    func columns(_ notes: [Note]) -> [KanbanColumn] {
        let groups = Dictionary(grouping: notes) { note in
            groupBy == "status" ? note.status : note.columnValue(groupBy)
        }
        let keys = ordered(Set(groups.keys).union([""]))
        return keys.filter { !hidden.contains($0) }.map {
            KanbanColumn(id: $0, notes: groups[$0] ?? [], collapsed: collapsed.contains($0))
        }
    }

    private func ordered(_ values: Set<String>) -> [String] {
        let configured = order.filter { showEmpty || values.contains($0) }
        let extras = values.subtracting(configured)
        let sorted = extras.subtracting([""]).sorted { $0.localizedCompare($1) == .orderedAscending }
        return configured + sorted + (extras.contains("") ? [""] : [])
    }
}

private extension Note {
    func columnValue(_ key: String) -> String {
        guard let item = property(key), item.name == key else { return "" }
        return item.items?.joined(separator: ", ") ?? ""
    }
}
