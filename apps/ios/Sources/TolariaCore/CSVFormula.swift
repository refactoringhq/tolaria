import Foundation

struct CSVAddress: Sendable, Hashable {
    static let first = CSVAddress(row: 0, column: 0)
    let row: Int
    let column: Int
    var name: String { Self.label(column) + String(row + 1) }

    static func label(_ column: Int) -> String {
        let letter = String(UnicodeScalar(65 + column % 26) ?? "A")
        return column < 26 ? letter : label(column / 26 - 1) + letter
    }

    static func parse(_ text: Substring) -> Self? {
        let letters = text.utf8.prefix { (65...90).contains($0) }
        guard (1...2).contains(letters.count), let row = Int(text.dropFirst(letters.count)),
              (1...CSVDocument.rowLimit).contains(row) else { return nil }
        let column = letters.reduce(0) { $0 * 26 + Int($1) - 64 }
        return CSVAddress(row: row - 1, column: column - 1)
    }
}

/// Compute once per immutable document. No expressions are evaluated while
/// SwiftUI draws cells. Cache successes and failures and cap total reference
/// work even for thousands of overlapping aggregates or cyclic dependencies.
struct CSVFormula {
    private let rangePattern = #/(SUM|AVERAGE) *\( *([A-Z]{1,2}[1-9]\d{0,2}) *: *([A-Z]{1,2}[1-9]\d{0,2}) *\)/#
    private let pairPattern =
        #/([A-Z]{1,2}[1-9]\d{0,2}|\d+(?:\.\d*)?)(?: *([+*/-]) *([A-Z]{1,2}[1-9]\d{0,2}|\d+(?:\.\d*)?))?/#
    static let error = "#ERROR"
    private let rows: [[String]]
    private var visiting = Set<CSVAddress>()
    private var remaining = 65_536

    // A reference can exceed the depth limit in a long chain yet be valid
    // on its own. Reuse an answer only with the same recursion budget.
    private struct Reference: Hashable {
        let address: CSVAddress
        let depth: Int
    }

    private var numbers: [Reference: Double] = [:]
    private var failures = Set<Reference>()

    init(rows: [[String]]) {
        self.rows = rows.map { row in
            row.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        }
    }

    mutating func results() -> [CSVAddress: String]? {
        var results: [CSVAddress: String] = [:]
        var formatted: [String: String] = [:]
        for (row, cells) in rows.enumerated() {
            for (column, value) in cells.enumerated() where value.hasPrefix("=") {
                let address = CSVAddress(row: row, column: column)
                let result = formatted[value] ?? formattedResult(address)
                guard remaining >= 0 else { return nil }
                formatted[value] = result
                results[address] = result
            }
        }
        return results
    }

    private mutating func formattedResult(_ address: CSVAddress) -> String {
        guard let result = read(address) else { return Self.error }
        return result.formatted(.number.locale(Locale(identifier: "en_US_POSIX"))
            .grouping(.never).precision(.fractionLength(0...4)))
    }

    private mutating func read(_ address: CSVAddress) -> Double? {
        remaining -= 1
        let reference = Reference(address: address, depth: visiting.count)
        guard remaining >= 0, reference.depth < 16, rows.indices.contains(address.row),
              rows[address.row].indices.contains(address.column), !failures.contains(reference) else { return nil }
        if let number = numbers[reference] { return number }
        guard visiting.insert(address).inserted else { return nil }
        defer { visiting.remove(address) }
        let value = rows[address.row][address.column]
        guard let result = evaluate(value) else {
            failures.insert(reference)
            return nil
        }
        numbers[reference] = result
        return result
    }

    private mutating func evaluate(_ value: String) -> Double? {
        guard value.hasPrefix("=") else { return value.isEmpty ? 0 : Double(value)?.finiteCSVValue }
        guard value.utf8.count <= 128, value.utf8.allSatisfy({ $0 < 128 }) else { return nil }
        let expression = value.dropFirst().uppercased().trimmingCharacters(in: .whitespaces)
        if expression.contains("(") { return aggregate(expression) }
        return arithmetic(expression)
    }

    private mutating func aggregate(_ expression: String) -> Double? {
        guard let range = expression.wholeMatch(of: rangePattern),
              let start = CSVAddress.parse(range.2), let end = CSVAddress.parse(range.3),
              start.column == end.column, start.row <= end.row, end.row < rows.count,
              rows[end.row].indices.contains(end.column) else { return nil }
        return aggregate(column: start.column, rows: start.row...end.row, average: range.1 == "AVERAGE")
    }

    private mutating func aggregate(column: Int, rows indices: ClosedRange<Int>, average: Bool) -> Double? {
        var total = 0.0
        var count = 0
        for row in indices {
            guard let value = read(CSVAddress(row: row, column: column)) else { return nil }
            if rows[row][column].isEmpty { continue }
            total += value
            count += 1
        }
        if average { total /= Double(count) }
        return total.finiteCSVValue
    }

    private mutating func arithmetic(_ expression: String) -> Double? {
        guard let pair = expression.wholeMatch(of: pairPattern), let left = operand(pair.1) else { return nil }
        guard let operation = pair.2, let rhs = pair.3 else { return left }
        guard let right = operand(rhs) else { return nil }
        switch operation {
        case "+": return (left + right).finiteCSVValue
        case "-": return (left - right).finiteCSVValue
        case "*": return (left * right).finiteCSVValue
        case "/": return (left / right).finiteCSVValue
        default: return nil
        }
    }

    private mutating func operand(_ text: Substring) -> Double? {
        if let address = CSVAddress.parse(text) { return read(address) }
        return Double(text)?.finiteCSVValue
    }
}

private extension Double {
    var finiteCSVValue: Double? { isFinite ? self : nil }
}
