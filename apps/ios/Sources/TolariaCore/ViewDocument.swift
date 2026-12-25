import Foundation
import Yams

struct ViewMap {
    private var values = [String: Node]()
    private var marks = [(key: String, line: Int, column: Int)]()

    init(_ source: String) throws {
        guard source.utf16.count <= 262_144, let node = try Yams.compose(yaml: source) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        try self.init(node)
    }

    init(_ node: Node) throws {
        guard let mapping = node.mapping else { throw CocoaError(.fileReadCorruptFile) }
        for (key, value) in mapping {
            guard let name = key.scalar?.string, values[name] == nil, let mark = key.mark else {
                throw CocoaError(.fileReadCorruptFile)
            }
            values[name] = value
            marks.append((name, mark.line - 1, mark.column))
        }
    }

    subscript(key: String) -> Node? { values[key] }

    func text(_ key: String) -> String? {
        guard let scalar = values[key]?.scalar else { return nil }
        if scalar.style == .plain, ["", "null", "~"].contains(scalar.string.lowercased()) { return nil }
        return scalar.string
    }

    func list(_ key: String) -> [String] {
        let items = values[key]?.array().compactMap { $0.scalar?.string } ?? []
        var seen = Set<String>()
        return items.filter { seen.insert($0).inserted }
    }

    func flag(_ key: String) -> Bool {
        values[key]?.scalar?.style == .plain && text(key)?.lowercased() == "true"
    }

    // Only top-level block keys can be replaced without re-emitting desktop-only presentation data.
    func replacing(_ changes: [String: String], in source: String) throws -> String {
        guard !changes.isEmpty else { return source }
        let newline = source.contains("\r\n") ? "\r\n" : "\n"
        var lines = source.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline).map(String.init)
        var end = lines.count
        for mark in marks.reversed() {
            guard mark.column == 1, mark.line < end else { throw NotePropertyError.unsafeReplacement }
            if let value = changes[mark.key] {
                let last = Self.lastLine(lines, from: mark.line, to: end)
                let comment = Self.comment(lines[mark.line])
                lines.replaceSubrange(mark.line...last, with: ["\(mark.key): \(value)\(comment)"])
            }
            end = mark.line
        }
        let additions = changes.keys.filter { values[$0] == nil }.sorted()
        lines.insert(contentsOf: additions.map { "\($0): \(changes[$0] ?? "")" }, at: end)
        return lines.joined(separator: "\n").replacingOccurrences(of: "\n", with: newline)
    }

    private static func lastLine(_ lines: [String], from: Int, to end: Int) -> Int {
        var index = end - 1
        while index > from {
            let text = lines[index].trimmingCharacters(in: .whitespaces)
            guard text.isEmpty || text.hasPrefix("#") || text == "..." else { break }
            index -= 1
        }
        return index
    }

    private static func comment(_ line: String) -> String {
        let content = "^(?:[^\"'#]|\"(?:\\\\.|[^\"\\\\])*\"|'(?:''|[^'])*')*+(?=#)"
        guard let prefix = line.range(of: content, options: .regularExpression),
              line[..<prefix.upperBound].last?.isWhitespace == true else { return "" }
        return " " + line[prefix.upperBound...]
    }
}

extension ViewDraft {
    func source(replacing view: SavedView?, order: Int) throws -> String {
        guard valid else { throw CocoaError(.fileWriteInvalidFileName) }
        let fields = try encoded()
        guard let view else {
            let lines = ["name", "icon", "color", "sort", "listPropertiesDisplay", "filters"].compactMap { key in
                fields[key].map { "\(key): \($0)" }
            }
            return (lines + ["order: \(order)", ""]).joined(separator: "\n")
        }
        let prior = try view.draft.encoded()
        let changes = fields.filter { prior[$0.key] != $0.value }
        return try ViewMap(view.source).replacing(changes, in: view.source)
    }

    private func encoded() throws -> [String: String] {
        try [
            "name": NoteValue.quoted(name.trimmingCharacters(in: .whitespacesAndNewlines)),
            "icon": icon.isEmpty ? "null" : NoteValue.quoted(icon),
            "color": color.isEmpty ? "null" : NoteValue.quoted(color),
            "sort": NoteValue.quoted(sort),
            "listPropertiesDisplay": NoteValue.quoted(display),
            "filters": "\n" + filters.yaml(indent: "  ")
        ]
    }
}

extension RuleGroup {
    static func parse(_ node: Node) throws -> RuleGroup {
        var budget = 8192
        return try parse(ViewMap(node), depth: 0, budget: &budget)
    }

    private static func parse(_ data: ViewMap, depth: Int, budget: inout Int) throws -> RuleGroup {
        let any = data["any"] != nil
        guard depth <= 32, any != (data["all"] != nil), let group = data[any ? "any" : "all"] else {
            throw CocoaError(.fileReadCorruptFile)
        }
        let nodes = group.array()
        guard nodes.count <= budget, group.sequence != nil || group.scalar?.string == "" else {
            throw CocoaError(.fileReadCorruptFile)
        }
        budget -= nodes.count
        let children: [RuleNode] = try nodes.map {
            let record = try ViewMap($0)
            if record["field"] != nil { return .rule(try ViewRule(record)) }
            return .group(try parse(record, depth: depth + 1, budget: &budget))
        }
        return RuleGroup(any: any, children: children)
    }

    func yaml(indent: String) throws -> String {
        let heading = indent + (any ? "any:" : "all:")
        guard !children.isEmpty else { return heading + " []" }
        let list = try children.map { child -> String in
            let nested = indent + "    "
            switch child {
            case .group(let group): return indent + "  -\n" + (try group.yaml(indent: nested))
            case .rule(let rule): return indent + "  - " + (try rule.yaml(indent: nested))
            }
        }
        return ([heading] + list).joined(separator: "\n")
    }
}

private extension ViewRule {
    init(_ data: ViewMap) throws {
        guard let key = data.text("field"), let raw = data.text("op"),
              let operation = RuleOp(rawValue: raw) else { throw CocoaError(.fileReadCorruptFile) }
        let text = data["value"]?.sequence == nil ? data.text("value") ?? "" : InspectorList.format(data.list("value"))
        self.init(field: key, operation: operation, value: text, regex: data.flag("regex"))
    }

    func yaml(indent: String) throws -> String {
        var lines = ["field: " + (try NoteValue.quoted(field)), "op: " + operation.rawValue]
        if operation.allowsRegex && regex { lines.append("regex: true") }
        if operation.needsValue {
            let raw = try operation.multiple ? NoteValue.quoted(values) : NoteValue.quoted(value)
            lines.append("value: " + raw)
        }
        return lines.joined(separator: "\n" + indent)
    }
}
