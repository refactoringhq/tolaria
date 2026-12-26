import Foundation
import Yams

enum MergedDocument {
    case note, view, configuration

    init?(path: String) {
        let name = path.lowercased()
        if name.hasSuffix(".md") {
            self = .note
        } else if name.hasPrefix("views/") || name.hasPrefix(".laputa/views/"),
                  name.hasSuffix(".yaml") || name.hasSuffix(".yml") {
            self = .view
        } else if name.hasPrefix("config/"), name.hasSuffix(".json") {
            self = .configuration
        } else {
            return nil
        }
    }

    func validate(_ data: Data) throws {
        guard let source = String(data: data, encoding: .utf8), (try? accepts(source)) == true else {
            throw GitFailure.unsupportedConflict
        }
    }

    private func accepts(_ source: String) throws -> Bool {
        switch self {
        case .configuration:
            return try MergedConfiguration.accepts(source)
        case .view:
            guard let root = try Self.parse(source) else { return false }
            return MergedView.accepts(root)
        case .note:
            guard let header = try Self.frontmatter(source) else { return true }
            guard let root = try Self.parse(header) else { return true }
            return Self.acceptsNoteFields(root)
        }
    }

    // Match TolariaCore.NoteHeader.canonical for root properties only. A merge
    // can produce two distinct YAML keys that the editor treats as one field.
    private static let aliases = [
        "archived": "_archived", "favorite": "_favorite", "favorite_index": "_favorite_index",
        "icon": "_icon", "is_a": "type", "sidebar_label": "_sidebar_label",
        "order": "_order", "sort": "_sort", "width": "_width"
    ]

    private static func acceptsNoteFields(_ root: Node) -> Bool {
        guard let mapping = root.mapping else { return root.tag == Tag(.null) }
        var seen = Set<String>()
        for (key, _) in mapping {
            guard let name = key.scalar?.string else { return false }
            let normalized = name.lowercased().split(whereSeparator: \.isWhitespace).joined(separator: "_")
            let canonical = aliases[normalized] ?? normalized
            guard !canonical.isEmpty, seen.insert(canonical).inserted else { return false }
        }
        return true
    }

    private static let limit = 262_144

    private static func frontmatter(_ source: String) throws -> String? {
        var rest = source.dropFirst(source.hasPrefix("\u{FEFF}") ? 1 : 0)
        guard delimiter(rest.prefix(while: { !$0.isNewline })) else { return nil }
        rest = rest.drop(while: { !$0.isNewline }).dropFirst()
        var lines: [Substring] = []
        var length = 0
        while !rest.isEmpty {
            let line = rest.prefix { !$0.isNewline }
            if delimiter(line) { return lines.joined(separator: "\n") }
            length += line.utf16.count + (lines.isEmpty ? 0 : 1)
            guard length <= limit else { throw GitFailure.unsupportedConflict }
            lines.append(line)
            rest = rest[line.endIndex...].dropFirst()
        }
        throw GitFailure.unsupportedConflict
    }

    private static func delimiter(_ line: Substring) -> Bool {
        line.hasPrefix("---") && line.dropFirst(3).allSatisfy(\.isWhitespace)
    }

    private static func parse(_ yaml: String) throws -> Node? {
        guard yaml.utf16.count <= limit else { throw GitFailure.unsupportedConflict }
        let boolean = try Resolver.Rule(.bool, "^(?:true|True|TRUE|false|False|FALSE)$")
        let schema = Resolver.basic.appending(.null).appending(.int).appending(.float).appending(boolean)
        let parser = try Parser(yaml: yaml, resolver: schema)
        guard let root = try parser.singleRoot() else { return nil }
        // Nodes hold weak anchor references. Keep the parser alive while counting aliases.
        try withExtendedLifetime(parser) { try checkNodes(root) }
        return root
    }

    private static func count(_ anchor: Anchor?, references: inout [Anchor: Int]) throws {
        guard let anchor else { return }
        references[anchor, default: 0] += 1
        // The defining occurrence plus at most 32 uses of this alias.
        guard references[anchor, default: 0] <= 33 else { throw GitFailure.unsupportedConflict }
    }

    // Traverse the composed nodes without expanding aliases into native dictionaries.
    private static func checkNodes(_ root: Node) throws {
        var stack = [root]
        var references = [Anchor: Int]()
        let accepted: Set<Tag> = [Tag(.map), Tag(.seq), Tag(.str), Tag(.bool), Tag(.int), Tag(.float), Tag(.null)]
        while let current = stack.popLast() {
            guard accepted.contains(current.tag) else { throw GitFailure.unsupportedConflict }
            try count(current.anchor, references: &references)
            if let items = current.sequence { stack.append(contentsOf: items) }
            for (key, value) in current.mapping ?? [:] { stack.append(contentsOf: [key, value]) }
        }
    }
}
