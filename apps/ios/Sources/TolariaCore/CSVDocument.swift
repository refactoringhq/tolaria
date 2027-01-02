import Foundation

/// A rectangular CSV backed by the literal editor's text. Decline ambiguous
/// input instead of guessing delimiters, padding rows or rewriting the file.
struct CSVDocument: Sendable {
    static let byteLimit = 256 * 1024
    static let rowLimit = 500
    static let columnLimit = 64
    static let cellLimit = 5_000
    let source: String
    private let rows: [[CSVField]]
    private let format: LiteralFileFormat?
    private let results: [CSVAddress: String]
    private let separator: String
    private let terminated: Bool
    private let fileByteCount: Int

    var rowCount: Int { rows.count }
    var columnCount: Int { rows.first?.count ?? 0 }

    init?(file: String) {
        guard file.utf8.count <= Self.byteLimit else { return nil }
        let format = LiteralFileFormat(file)
        self.init(format.text, format: format)
    }

    init?(_ source: String, format: LiteralFileFormat? = nil) {
        guard source.utf8.count <= Self.byteLimit, !source.utf8.contains(0) else { return nil }
        // LiteralFileWriter restores the BOM and line endings before writing.
        fileByteCount = (format?.source(source) ?? source).utf8.count
        guard fileByteCount <= Self.byteLimit else { return nil }
        var reader = CSVReader(source)
        guard let rows = reader.read() else { return nil }
        var calculator = CSVFormula(rows: rows.map { $0.map(\.value) })
        guard let results = calculator.results() else { return nil }
        self.results = results
        self.format = format
        self.rows = rows
        self.source = source
        separator = reader.separator ?? "\n"
        terminated = reader.terminated
    }

    private func field(_ address: CSVAddress) -> CSVField? {
        guard rows.indices.contains(address.row) else { return nil }
        let row = rows[address.row]
        return row.indices.contains(address.column) ? row[address.column] : nil
    }

    func raw(_ address: CSVAddress) -> String? { field(address)?.value }

    func display(_ address: CSVAddress) -> String {
        results[address] ?? raw(address) ?? ""
    }

    func editing(_ address: CSVAddress, value: String) -> Self? {
        guard let current = field(address), value.utf8.count <= CSVField.byteLimit else { return nil }
        var bytes = Array(source.utf8)
        bytes.replaceSubrange(current.range, with: current.encoding(value).utf8)
        guard let text = workspaceUTF8(Data(bytes)), let edited = Self(text, format: format),
              edited.results[address] != CSVFormula.error else { return nil }
        return edited
    }

    var canAddColumn: Bool {
        columnCount < Self.columnLimit && (columnCount + 1) * rowCount <= Self.cellLimit
            && fileByteCount + rowCount <= Self.byteLimit
    }

    /// Append at each record boundary. A quoted field may span physical lines.
    /// No existing cell moves, so formula references stay byte-for-byte intact.
    func addingColumn() -> Self? {
        guard canAddColumn else { return nil }
        let bytes = Array(source.utf8)
        var expanded = Data(capacity: bytes.count + rowCount)
        var start = 0
        for row in rows {
            guard let end = row.last?.range.upperBound else { return nil }
            expanded.append(contentsOf: bytes[start..<end])
            expanded.append(44)
            start = end
        }
        expanded.append(contentsOf: bytes[start...])
        guard let text = workspaceUTF8(expanded) else { return nil }
        return Self(text, format: format)
    }

    func addingRow() -> Self? {
        guard rowCount < Self.rowLimit, (rowCount + 1) * columnCount <= Self.cellLimit else { return nil }
        let blank = String(repeating: ",", count: columnCount - 1)
        return Self(source + (terminated ? blank + separator : separator + blank), format: format)
    }
}

private struct CSVField: Sendable {
    static let byteLimit = 8_192
    let value: String
    let range: Range<Int>
    let quoted: Bool

    func encoding(_ replacement: String) -> String {
        guard quoted || replacement.utf8.contains(where: { [34, 44, 13, 10].contains($0) }) else {
            return replacement
        }
        return "\"" + replacement.replacingOccurrences(of: "\"", with: "\"\"") + "\""
    }
}

/// Byte offsets avoid splitting CRLF graphemes and preserve every unedited
/// token, including Unicode normalization, escaped quotes and empty fields.
private struct CSVReader {
    private let bytes: [UInt8]
    private var offset: Int
    private(set) var separator: String?
    private(set) var terminated = false

    init(_ source: String) {
        bytes = Array(source.utf8)
        offset = bytes.starts(with: [0xEF, 0xBB, 0xBF]) ? 3 : 0
    }

    mutating func read() -> [[CSVField]]? {
        var rows: [[CSVField]] = []
        while offset < bytes.count {
            guard let row = readRow(), row.count > 1, row.count == (rows.first?.count ?? row.count),
                  rows.count < CSVDocument.rowLimit,
                  (rows.count + 1) * row.count <= CSVDocument.cellLimit else { return nil }
            rows.append(row)
        }
        return rows.isEmpty ? nil : rows
    }

    private var next: UInt8? { offset < bytes.count ? bytes[offset] : nil }

    private mutating func readRow() -> [CSVField]? {
        var row: [CSVField] = []
        while true {
            guard row.count < CSVDocument.columnLimit, let field = readField() else { return nil }
            row.append(field)
            if next != 44 { break }
            offset += 1
        }
        return readSeparator() ? row : nil
    }

    private mutating func readSeparator() -> Bool {
        terminated = next != nil
        guard terminated else { return true }
        guard next == 13 || next == 10 else { return false }
        let start = offset
        offset += 1
        if bytes[start] == 13, next == 10 { offset += 1 }
        if separator == nil { separator = workspaceUTF8(Data(bytes[start..<offset])) }
        return true
    }

    private mutating func readField() -> CSVField? {
        let start = offset
        let quoted = next == 34
        guard let value = quoted ? quotedValue() : plainValue(),
              value.utf8.count <= CSVField.byteLimit else { return nil }
        return CSVField(value: value, range: start..<offset, quoted: quoted)
    }

    private mutating func plainValue() -> String? {
        let start = offset
        while let byte = next, byte != 44, byte != 13, byte != 10 {
            if byte == 34 { return nil }
            offset += 1
        }
        return workspaceUTF8(Data(bytes[start..<offset]))
    }

    private mutating func quotedValue() -> String? {
        offset += 1
        var value: [UInt8] = []
        while let byte = next {
            offset += 1
            if byte == 34 {
                if next != 34 { return workspaceUTF8(Data(value)) }
                offset += 1
            }
            value.append(byte)
        }
        return nil
    }
}
