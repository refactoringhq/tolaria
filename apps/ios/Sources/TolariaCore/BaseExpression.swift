import Foundation

/// Compile the supported Bases grammar to the same rules as editable YAML views.
/// Expressions are data, never passed to a scripting engine.
final class BaseExpression {
    private var tokens: ArraySlice<String>
    private static let lexer = try? NSRegularExpression(
        pattern: #"\s+|&&|\|\||==|!=|[!<>().,]|[0-9]+(?:\.[0-9]+)?|[\p{L}_$][\p{L}\p{N}_$]*|"# +
            #""(?:[^"\\]++|\\.)*+"|'(?:[^'\\]++|\\.)*+'"#
    )
    private static let operators = ["==", "!=", "<", ">"]
    private static let paired: [RuleOp: RuleOp] = [
        .equals: .notEquals, .contains: .notContains, .anyOf: .noneOf, .empty: .nonempty
    ]

    init(_ source: String) throws {
        var parts = [String]()
        let string = source as NSString
        var range = NSRange(location: 0, length: string.length)
        while range.length > 0 {
            guard let match = Self.lexer?.firstMatch(in: source, options: .anchored, range: range) else {
                throw Unsupported.expression
            }
            let value = string.substring(with: match.range)
            if value.first?.isWhitespace == false { parts.append(value) }
            guard parts.count <= 8192 else { throw Unsupported.expression }
            range.location += match.range.length
            range.length -= match.range.length
        }
        tokens = parts[...]
    }

    private enum Unsupported: Error { case expression }

    func parse() throws -> RuleNode {
        let result = try disjunction(0)
        guard tokens.isEmpty else { throw Unsupported.expression }
        return result
    }

    static func inverted(_ node: RuleNode) throws -> RuleNode {
        switch node {
        case .group(let group):
            return .group(RuleGroup(any: !group.any, children: try group.children.map(inverted)))
        case .rule(var rule):
            let direct = paired[rule.operation]
            guard let inverse = direct ?? paired.first(where: { $0.value == rule.operation })?.key else {
                throw Unsupported.expression
            }
            rule.operation = inverse
            return .rule(rule)
        }
    }

    private func disjunction(_ depth: Int) throws -> RuleNode {
        var items = [try conjunction(depth)]
        while consume("||") { items.append(try conjunction(depth)) }
        return items.count == 1 ? items[0] : .group(RuleGroup(any: true, children: items))
    }

    private func conjunction(_ depth: Int) throws -> RuleNode {
        var items = [try unary(depth)]
        while consume("&&") { items.append(try unary(depth)) }
        return items.count == 1 ? items[0] : .group(RuleGroup(children: items))
    }

    private func unary(_ depth: Int) throws -> RuleNode {
        guard depth <= 32 else { throw Unsupported.expression }
        if consume("!") { return try Self.inverted(unary(depth + 1)) }
        if consume("(") {
            let item = try disjunction(depth + 1)
            try require(")")
            return item
        }
        return .rule(try comparison(depth))
    }

    private func comparison(_ depth: Int) throws -> ViewRule {
        if let constant = try literal(depth) {
            let symbol = try comparisonSymbol()
            let reversed = ["<": ">", ">": "<"]
            return try constant.rule(field: Self.field(path()), symbol: reversed[symbol] ?? symbol)
        }
        let keys = try path()
        if consume("(") { return try call(keys, depth: depth + 1) }
        let field = try Self.field(keys)
        guard let symbol = tokens.first, Self.operators.contains(symbol) else {
            return ViewRule(field: field, operation: .nonempty)
        }
        tokens.removeFirst()
        guard let value = try literal(depth) else { throw Unsupported.expression }
        return try value.rule(field: field, symbol: symbol)
    }

    private func comparisonSymbol() throws -> String {
        guard let symbol = tokens.popFirst(), Self.operators.contains(symbol) else { throw Unsupported.expression }
        return symbol
    }

    private func call(_ keys: [String], depth: Int) throws -> ViewRule {
        guard depth <= 32 else { throw Unsupported.expression }
        if keys == ["file", "hasTag"] { return try tags() }
        if keys == ["file", "hasProperty"] {
            let property = try quoted()
            try require(")")
            return ViewRule(field: property, operation: .nonempty)
        }
        let field = try Self.field(Array(keys.dropLast()))
        if keys.last == "isEmpty", consume(")") { return ViewRule(field: field, operation: .empty) }
        guard keys.last == "contains", let value = try literal(depth) else { throw Unsupported.expression }
        try require(")")
        return ViewRule(field: field, operation: .contains, value: value.text)
    }

    private func tags() throws -> ViewRule {
        var values = [String]()
        repeat {
            values.append(String(try quoted().drop(while: { $0 == "#" })))
        } while consume(",")
        try require(")")
        return ViewRule(field: "tags", operation: .anyOf, value: InspectorList.format(values))
    }

    private static func field(_ keys: [String]) throws -> String {
        if keys.count == 1 { return keys[0] }
        if keys.count == 2, keys[0] == "note" { return keys[1] }
        if keys == ["file", "name"] { return "filename" }
        if keys == ["file", "tags"] { return "tags" }
        throw Unsupported.expression
    }

    private func path() throws -> [String] {
        var keys = [String]()
        repeat {
            guard let key = tokens.popFirst(), let start = key.first,
                  start.isLetter || start == "_" || start == "$" else { throw Unsupported.expression }
            keys.append(key)
        } while consume(".")
        return keys
    }

    private struct Literal {
        let text: String
        var date = false

        func rule(field: String, symbol: String) throws -> ViewRule {
            let operation: RuleOp
            switch symbol {
            case "==": operation = .equals
            case "!=": operation = .notEquals
            case "<" where date: operation = .before
            case ">" where date: operation = .after
            default: throw Unsupported.expression
            }
            return ViewRule(field: field, operation: operation, value: text)
        }
    }

    private func literal(_ depth: Int) throws -> Literal? {
        guard let token = tokens.first else { throw Unsupported.expression }
        if isQuoted(token) { return Literal(text: try quoted()) }
        if consume("true") || consume("false") { return Literal(text: token) }
        if token.first?.isNumber == true {
            guard let number = Double(token), number.isFinite else { throw Unsupported.expression }
            tokens.removeFirst()
            let text = String(number)
            return Literal(text: text.hasSuffix(".0") ? String(text.dropLast(2)) : text)
        }
        guard ["today", "now", "date"].contains(token), tokens.dropFirst().first == "(" else { return nil }
        guard depth < 32 else { throw Unsupported.expression }
        tokens.removeFirst(2)
        let day = token == "date" ? try quoted() : "today"
        try require(")")
        return Literal(text: day, date: true)
    }

    private func isQuoted(_ token: String) -> Bool { token.first == "\"" || token.first == "'" }

    private func quoted() throws -> String {
        guard let token = tokens.popFirst(), isQuoted(token) else { throw Unsupported.expression }
        var result = ""
        var escaped = false
        for char in token.dropFirst().dropLast() {
            if !escaped && char == "\\" {
                escaped = true
            } else {
                result.append(char)
                escaped = false
            }
        }
        return result
    }

    private func consume(_ token: String) -> Bool {
        guard tokens.first == token else { return false }
        tokens.removeFirst()
        return true
    }

    private func require(_ token: String) throws {
        guard consume(token) else { throw Unsupported.expression }
    }
}
