import Foundation
import Yams

struct SavedView: Identifiable {
    let path: String
    let name: String
    let order: Int
    let sort: String
    let source: String
    private let filter: NoteFilter
    var id: String { path }

    init(path: String, source: String) throws {
        guard let data = try Yams.load(yaml: source) as? [String: Any],
              let name = data["name"] as? String, !name.isEmpty else { throw CocoaError(.fileReadCorruptFile) }
        self.path = path
        self.source = source
        self.name = name
        order = data["order"] as? Int ?? .max
        sort = data["sort"] as? String ?? "modified:desc"
        filter = try NoteFilter.parse(data["filters"] ?? ["all": []])
    }

    static func read(from files: [VaultFile]) -> [SavedView] {
        files.compactMap { file in
            guard file.path.hasPrefix("views/") || file.path.hasPrefix(".laputa/views/"),
                  ["yml", "yaml"].contains((file.path as NSString).pathExtension),
                  let source = file.source else { return nil }
            return try? SavedView(path: file.path, source: source)
        }.sorted { $0.order < $1.order }
    }

    func rows(in library: Library) -> [Note] {
        let eligible = library.notes.filter { !$0.archived && filter.matches($0) }
        return sorted(eligible)
    }

    private func sorted(_ eligible: [Note]) -> [Note] {
        let parts = sort.split(separator: ":")
        let field = String(parts.dropLast().last ?? "modified")
        if field == "modified" { return parts.last == "asc" ? eligible.reversed() : eligible }
        let ascending = parts.last != "desc"
        return eligible.sorted { left, right in
            let lhs = left.value(for: field)
            let rhs = right.value(for: field)
            if lhs.isEmpty || rhs.isEmpty { return !lhs.isEmpty }
            return lhs.localizedStandardCompare(rhs) == (ascending ? .orderedAscending : .orderedDescending)
        }
    }
}

private enum NoteFilter {
    case all([NoteFilter])
    case any([NoteFilter])
    case condition(FieldCondition)

    static func parse(_ node: Any) throws -> NoteFilter {
        guard let record = node as? [String: Any] else { throw CocoaError(.fileReadCorruptFile) }
        if let all = record["all"] as? [Any] { return .all(try all.map(parse)) }
        if let any = record["any"] as? [Any] { return .any(try any.map(parse)) }
        return try .condition(FieldCondition(record))
    }

    func matches(_ note: Note) -> Bool {
        switch self {
        case .all(let rules): rules.allSatisfy { $0.matches(note) }
        case .any(let rules): rules.contains { $0.matches(note) }
        case .condition(let rule): rule.matches(note)
        }
    }
}

private struct FieldCondition {
    let field: String
    let operation: String
    let values: [String]
    let regex: NSRegularExpression?

    init(_ data: [String: Any]) throws {
        guard let key = data["field"] as? String, let operation = data["op"] as? String else {
            throw CocoaError(.fileReadCorruptFile)
        }
        field = key
        self.operation = operation
        let raw = data["value"] ?? ""
        let list = (raw as? [Any]) ?? [raw]
        values = list.map { String(describing: $0).folded }
        if data["regex"] as? Bool == true, let pattern = raw as? String {
            regex = try NSRegularExpression(pattern: pattern, options: .caseInsensitive)
        } else {
            regex = nil
        }
    }

    func matches(_ note: Note) -> Bool {
        let value = note.value(for: field).folded
        switch operation {
        case "is_empty": return value.isEmpty
        case "is_not_empty": return !value.isEmpty
        case "before": return !value.isEmpty && value < (values.first ?? "")
        case "after": return !value.isEmpty && value > (values.first ?? "")
        default: return compare(value)
        }
    }

    private func compare(_ value: String) -> Bool {
        let hasMatch = patternMatches(value)
        switch operation {
        case "equals", "any_of", "contains": return hasMatch
        case "not_equals", "none_of", "not_contains": return !hasMatch
        default: return false
        }
    }

    private func patternMatches(_ value: String) -> Bool {
        if let regex {
            return regex.firstMatch(in: value, range: NSRange(value.startIndex..., in: value)) != nil
        }
        return textMatches(value)
    }

    private func textMatches(_ value: String) -> Bool {
        if operation.hasSuffix("contains") { return values.contains { value.contains($0) } }
        let parts = value.split(separator: ",").map { String($0).folded }
        return values.contains(value) || !Set(parts).isDisjoint(with: values)
    }
}

extension Note {
    func value(for key: String) -> String {
        switch key.folded {
        case "title": title
        case "type": type
        case "status": status
        case "tags": tags.joined(separator: ", ")
        case "path": path
        default: fields.first { $0.key.folded == key.folded }?.value ?? ""
        }
    }
}
