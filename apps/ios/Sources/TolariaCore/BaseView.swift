import Foundation
import Yams

enum BaseWarning: Equatable {
    case file(String)
    case formula(String)
    case filter(String)

    var detail: String {
        switch self {
        case .file(let text), .formula(let text), .filter(let text): text
        }
    }
}

extension SavedView {
    static func isBase(_ path: String) -> Bool {
        path.lowercased().hasSuffix(".base") && !path.split(separator: "/").contains { $0.hasPrefix(".") }
    }

    init(basePath: String, content: String?) {
        path = basePath
        source = content ?? ""
        let name = ((basePath as NSString).lastPathComponent as NSString).deletingPathExtension
        guard let content, let document = try? BaseDocument(content) else {
            draft = ViewDraft(name: name, filters: RuleGroup(any: true))
            order = .max
            board = nil
            warnings = [.file(basePath)]
            return
        }
        draft = document.draft(name)
        order = document.options?.text("order").flatMap(Int.init) ?? .max
        board = KanbanLayout(document.options?["presentation"])
        warnings = document.warnings
    }
}

extension VaultFile {
    // Keep imported definitions separate from mutable text in the operation catalog.
    // The disk actor reads and compiles them before handing the snapshot to SwiftUI.
    mutating func readBase(in root: URL, size: Int) {
        guard SavedView.isBase(path) else { return }
        var content: String?
        if size <= BaseDocument.limit, let snapshot = try? CoordinatedWorkspaceFile(root: root).read(path),
           snapshot.data.count <= BaseDocument.limit {
            content = String(data: snapshot.data, encoding: .utf8)
            textDigest = textRecoveryDigest(snapshot.data)
        }
        baseView = SavedView(basePath: path, content: content)
    }
}

private struct BaseDocument {
    static let limit = 1_048_576
    let options: ViewMap?
    let warnings: [BaseWarning]
    private let filters: RuleGroup
    private let view: ViewMap?

    init(_ source: String) throws {
        guard source.utf8.count <= Self.limit else { throw CocoaError(.fileReadTooLarge) }
        let root = try Self.document(source)
        let first = root?["views"]?.sequence?.first
        view = first.flatMap { try? ViewMap($0) }
        options = view?["tolaria"].flatMap { try? ViewMap($0) }
        var reader = BaseFilter()
        let nodes = [root, view].compactMap { $0?["filters"] }.map { reader.parse($0) }
        filters = RuleGroup(children: nodes)
        warnings = Self.formulas(root?["formulas"]) + reader.warnings
    }

    private static func document(_ source: String) throws -> ViewMap? {
        let resolver = try Resolver.default.removing(.timestamp).replacing(.bool, with: "^(?:true|false)$")
        guard let root = try Yams.compose(yaml: source, resolver), root.tag != Tag(.null) else { return nil }
        var bounds = BaseBounds()
        try bounds.validate(root)
        return try ViewMap(root)
    }

    private static func formulas(_ node: Node?) -> [BaseWarning] {
        guard let mapping = node?.mapping else { return [] }
        return mapping.map { key, value in
            .formula((key.scalar?.string ?? "") + ": " + (value.scalar?.string ?? ""))
        }
    }

    func draft(_ name: String) -> ViewDraft {
        let display = view?["order"]?.array().compactMap { node in
            node.tag == Tag(.str) ? Self.property(node.scalar?.string ?? "") : nil
        } ?? []
        return ViewDraft(name: name, icon: options?.text("icon") ?? "", color: options?.text("color") ?? "",
                         sort: sort ?? "modified:desc", display: display, filters: filters)
    }

    private var sort: String? {
        guard let item = view?["sort"]?.sequence?.first, let fields = try? ViewMap(item),
              let path = fields.text("property"), let key = Self.sortKey(path) else { return nil }
        return key + (fields.text("direction")?.lowercased() == "desc" ? ":desc" : ":asc")
    }

    private static func sortKey(_ path: String) -> String? {
        let builtins = [
            "file.name": "title", "file.basename": "title", "file.ctime": "created", "file.mtime": "modified"
        ]
        if let key = builtins[path] { return key }
        guard let name = property(path) else { return nil }
        return name == "status" ? name : "property:" + name
    }

    private static func property(_ path: String) -> String? {
        let key = path.hasPrefix("note.") ? String(path.dropFirst(5)) : path
        return key.isEmpty || key.contains(".") ? nil : key
    }
}

private struct BaseBounds {
    private var nodes = 8192
    private var aliases = 32
    private var locations = Set<String>()
    private static let supported: Set<Tag.Name> = [.map, .seq, .str, .bool, .float, .int, .null]

    mutating func validate(_ node: Node, depth: Int = 0) throws {
        nodes -= 1
        // Yams expands aliases with the original mark. Count repeated locations,
        // including descendants of aliased collections, before evaluating any filters.
        if let mark = node.mark, !locations.insert("\(mark.line).\(mark.column)").inserted {
            aliases -= 1
        }
        guard depth <= 64, nodes >= 0, aliases >= 0, Self.supported.contains(Tag.Name(rawValue: node.tag.rawValue))
        else { throw CocoaError(.fileReadCorruptFile) }
        try validateMap(node, depth: depth)
        for item in node.array() { try validate(item, depth: depth + 1) }
    }

    private mutating func validateMap(_ node: Node, depth: Int) throws {
        if let mapping = node.mapping {
            _ = try ViewMap(node)
            for (key, value) in mapping {
                try validate(key, depth: depth + 1)
                try validate(value, depth: depth + 1)
            }
        }
    }
}

private struct BaseFilter {
    var warnings = [BaseWarning]()

    mutating func parse(_ node: Node) -> RuleNode {
        if let text = node.scalar?.string, node.tag == Tag(.str) {
            do {
                return try BaseExpression(text).parse()
            } catch {
                return unsupported(text)
            }
        }
        guard let mapping = node.mapping, mapping.count == 1, let (key, value) = mapping.first,
              let name = key.scalar?.string, ["and", "or", "not"].contains(name), let items = value.sequence else {
            return unsupported(node.scalar?.string ?? node.mapping?.first?.key.scalar?.string ?? "filters")
        }
        let count = warnings.count
        let group = RuleGroup(any: name != "and", children: items.map { parse($0) })
        guard name == "not" else { return .group(group) }
        // Never invert a failed conversion into an all-notes predicate.
        guard count == warnings.count else { return .group(RuleGroup(any: true)) }
        return (try? BaseExpression.inverted(.group(group))) ?? unsupported(name)
    }

    private mutating func unsupported(_ text: String) -> RuleNode {
        warnings.append(.filter(text))
        return .group(RuleGroup(any: true))
    }
}
