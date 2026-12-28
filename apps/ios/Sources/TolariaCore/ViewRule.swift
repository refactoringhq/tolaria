import Foundation

enum RuleOp: String, CaseIterable {
    case equals
    case notEquals = "not_equals"
    case contains
    case notContains = "not_contains"
    case anyOf = "any_of"
    case noneOf = "none_of"
    case empty = "is_empty"
    case nonempty = "is_not_empty"
    case before
    case after

    var allowsRegex: Bool { [.equals, .notEquals, .contains, .notContains].contains(self) }
    var multiple: Bool { self == .anyOf || self == .noneOf }
    var needsValue: Bool { self != .empty && self != .nonempty }
    var date: Bool { self == .before || self == .after }
    var negative: Bool { [.notContains, .notEquals, .noneOf].contains(self) }
    var includes: Bool { self == .contains || self == .notContains }
}

enum RuleNode: Equatable, Sendable {
    case rule(ViewRule)
    case group(RuleGroup)

    var valid: Bool {
        switch self {
        case .rule(let rule): rule.valid
        case .group(let group): group.valid
        }
    }

    func matches(_ note: Note, now: Date) -> Bool {
        switch self {
        case .rule(let rule): rule.matches(note, now: now)
        case .group(let group): group.matches(note, now: now)
        }
    }
}

struct RuleGroup: Equatable, Sendable {
    var any = false
    var children = [RuleNode]()

    var valid: Bool { children.allSatisfy(\.valid) }

    func matches(_ note: Note, now: Date) -> Bool {
        if any { return children.contains { $0.matches(note, now: now) } }
        return children.allSatisfy { $0.matches(note, now: now) }
    }
}

struct ViewRule: Equatable {
    var field: String
    var operation: RuleOp
    var value: String {
        didSet { pattern = regex ? ViewPattern.compile(value) : nil }
    }
    var regex: Bool {
        didSet { pattern = regex ? ViewPattern.compile(value) : nil }
    }

    private var pattern: NSRegularExpression?

    init(field: String = "type", operation: RuleOp = .equals, value: String = "", regex: Bool = false) {
        self.field = field
        self.operation = operation
        self.value = value
        self.regex = regex
        pattern = regex ? ViewPattern.compile(value) : nil
    }

    var values: [String] {
        if !operation.multiple { return [value] }
        return InspectorList.parts(value)?.filter { !$0.isEmpty } ?? []
    }

    var valid: Bool {
        guard !field.folded.isEmpty else { return false }
        if !operation.needsValue { return true }
        if operation.allowsRegex && regex { return pattern != nil }
        if operation.date { return ViewDate.parse(value, now: Date()) != nil }
        return !values.isEmpty && !value.folded.isEmpty
    }

    func matches(_ note: Note, now: Date) -> Bool {
        let actual = ViewField(note: note, field: field)
        if !operation.needsValue { return actual.empty == (operation == .empty) }
        if operation.allowsRegex && regex {
            guard let pattern else { return false }
            return actual.test(pattern) != operation.negative
        }
        if operation.date { return compareDate(actual, now: now) }
        if operation.multiple { return actual.matchesAny(values) != operation.negative }
        if operation.includes { return actual.contains(value) != operation.negative }
        return actual.equals(value, now: now) != operation.negative
    }

    private func compareDate(_ field: ViewField, now: Date) -> Bool {
        guard let raw = field.scalar, let date = ViewDate.parse(raw, now: now),
              let target = ViewDate.parse(value, now: now) else { return false }
        return operation == .before ? date < target : date > target
    }
}

private struct ViewField {
    let scalar: String?
    let items: [String]
    let links: [InspectorLink]
    let empty: Bool

    init(note: Note, field: String) {
        let value = note.value(for: field)
        let property = note.property(field)
        let list = property?.isList == true ? property?.items : nil
        items = list ?? [value]
        links = items.compactMap(InspectorLink.init)
        scalar = list == nil && links.isEmpty ? value : nil
        let flag = field.folded == "favorite" || field.folded == "archived"
        let boolean = flag || property?.plain == true
        empty = list?.isEmpty ?? (value.isEmpty || (boolean && value.lowercased() == "false"))
    }

    func test(_ pattern: NSRegularExpression) -> Bool {
        let targets = items + links.flatMap { [$0.target, $0.display] }
        return targets.contains {
            pattern.firstMatch(in: $0, range: NSRange($0.startIndex..., in: $0)) != nil
        }
    }

    func equals(_ target: String, now: Date) -> Bool {
        if let scalar, let date = ViewDate.parse(scalar, now: now), let expected = ViewDate.parse(target, now: now) {
            return Calendar.current.isDate(date, inSameDayAs: expected)
        }
        return items.count == 1 && matchesAny([target])
    }

    func contains(_ target: String) -> Bool {
        if let scalar { return scalar.folded.contains(target.folded) }
        if !links.isEmpty && InspectorLink(target) == nil {
            return links.contains { $0.target.folded.contains(target.folded) }
        }
        return matchesAny([target])
    }

    func matchesAny(_ values: [String]) -> Bool {
        let targets = Set(values.flatMap { value -> [String] in
            guard let link = InspectorLink(value) else { return [value.folded] }
            return [link.target.folded, link.display.folded]
        })
        if items.contains(where: { targets.contains($0.folded) }) { return true }
        return links.contains { targets.contains($0.target.folded) || targets.contains($0.display.folded) }
    }
}
