import Foundation

struct CSVRange {
    let start: CSVAddress
    let end: CSVAddress

    var name: String { start == end ? start.name : start.name + ":" + end.name }
    var rows: ClosedRange<Int> { min(start.row, end.row)...max(start.row, end.row) }
    var columns: ClosedRange<Int> { min(start.column, end.column)...max(start.column, end.column) }

    func contains(_ address: CSVAddress) -> Bool {
        rows.contains(address.row) && columns.contains(address.column)
    }
}

enum CSVNumberFormat: Hashable, CaseIterable {
    case number
    case dollar
    case euro
    case percentage

    func display(_ value: String, locale: Locale = .current) -> String {
        guard self != .number, let amount = Double(value.trimmingCharacters(in: .whitespacesAndNewlines)),
              amount.isFinite else { return value }
        switch self {
        case .number: return value
        case .dollar: return amount.formatted(.currency(code: "USD").locale(locale))
        case .euro: return amount.formatted(.currency(code: "EUR").locale(locale))
        case .percentage:
            guard (amount * 100).isFinite else { return value }
            return amount.formatted(.percent.precision(.fractionLength(0...4)).locale(locale))
        }
    }
}

/// Formatting belongs to this grid view alone. The raw editor, save and share
/// paths always use the source tokens, never the localized display strings.
struct CSVFormats {
    private var overrides: [CSVAddress: CSVNumberFormat] = [:]

    subscript(_ address: CSVAddress) -> CSVNumberFormat { overrides[address] ?? .number }

    func format(for range: CSVRange) -> CSVNumberFormat? {
        let first = self[range.start]
        if overrides.isEmpty || range.start == range.end { return first }
        for row in range.rows {
            for column in range.columns where self[CSVAddress(row: row, column: column)] != first {
                return nil
            }
        }
        return first
    }

    mutating func apply(_ format: CSVNumberFormat, to range: CSVRange) {
        for row in range.rows {
            for column in range.columns {
                overrides[CSVAddress(row: row, column: column)] = format == .number ? nil : format
            }
        }
    }
}
