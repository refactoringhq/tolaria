import Foundation

struct NoteOutline {
    enum Kind: Equatable {
        case heading(Int), text, table, rule, source(MarkdownSourceBlock.Kind)
    }

    struct Item: Identifiable, Equatable {
        let id: Int
        let title: String
        let kind: Kind

        var level: Int {
            if case .heading(let level) = kind { return level }
            return 0
        }
    }

    private let snapshot: String
    private let rootOffset: Int
    private let syntheticRoot: Bool
    private let multilineSpans: [ClosedRange<Int>]
    let raw: Bool
    let items: [Item]
    let blocks: [Item]

    var showsBlocksByDefault: Bool { !blocks.dropFirst().contains { $0.level > 0 } }

    init(_ text: String, title: String? = nil, raw: Bool = false) {
        snapshot = text
        self.raw = raw
        let document = raw ? MarkdownDocument(text) : nil
        let body = document?.unclosed == true ? "" : document?.body ?? text
        let offset = text.utf16.count - body.utf16.count
        let lines = BlockLine.lines(body)
        let parsed = ReadingRows.parse(lines)
        multilineSpans = parsed.compactMap { Self.multilineSpan($0, lines: lines, offset: offset) }
        let rows = parsed.map { row in
            Self.item(row, at: offset + lines[row.line].offset)
        }
        let root = Self.root(title: title, body: body, first: rows.first)
        syntheticRoot = !root.items.isEmpty && !root.duplicate
        rootOffset = root.duplicate ? rows.first?.id ?? offset : offset
        blocks = root.items + rows.dropFirst(root.duplicate ? 1 : 0)
        items = blocks.filter { $0.level > 0 }
    }

    private static func multilineSpan(_ row: ReadingRow, lines: [BlockLine], offset: Int) -> ClosedRange<Int>? {
        let range: NSRange
        switch row.kind {
        case .table(let table): range = table.range
        case .block(let source): range = source.range
        case .literal:
            // The reader joins literal lines with LF. Recover offsets from the original mixed endings.
            let breaks = row.text.lazy.filter(\.isNewline).count
            range = lines[row.line].range(through: lines[row.line + breaks])
        default: return nil
        }
        // Include the final caret, but leave the separator after a closed block outside it.
        return (offset + range.location)...(offset + NSMaxRange(range))
    }

    private static func root(title: String?, body: String, first: Item?) -> (items: [Item], duplicate: Bool) {
        guard let title, !title.isEmpty else { return ([], false) }
        let duplicate = first?.level == 1 && NotePreview(body).heading == title
        return ([Item(id: -1, title: title, kind: .heading(1))], duplicate)
    }

    private static func item(_ row: ReadingRow, at offset: Int) -> Item {
        switch row.kind {
        case .heading(let level):
            return Item(id: offset, title: row.text.trimmingCharacters(in: .whitespaces), kind: .heading(level))
        case .table(let table):
            return Item(id: offset, title: table.title, kind: .table)
        case .block(let source):
            let language = source.kind == .code ? source.language : ""
            return Item(id: offset, title: language, kind: .source(source.kind))
        case .rule:
            return Item(id: offset, title: "", kind: .rule)
        default:
            let label = row.inline.isEmpty ? row.text : row.inline.map(\.label).joined()
            let preview = label.prefix(140).prefix { !$0.isNewline }
            return Item(id: offset, title: preview.trimmingCharacters(in: .whitespaces), kind: .text)
        }
    }

    func adjacent(to selection: NSRange, forward: Bool) -> Item? {
        guard selection.length == 0, Range(selection, in: snapshot) != nil else { return nil }
        let line = (snapshot as NSString).lineRange(for: selection).location
        let start = multilineSpans.first { $0.contains(line) }?.lowerBound ?? line
        if forward { return blocks.first { offset(of: $0) > start } }
        return blocks.last { offset(of: $0) < start }
    }

    private func offset(of item: Item) -> Int { item.id < 0 ? rootOffset : item.id }

    func heading(for fragment: String) -> Item? {
        let name = fragment.folded
        guard !name.isEmpty else { return nil }
        // A collapsed opening H1 is a real heading. A filename-only row is a fallback.
        let headings = items.dropFirst(syntheticRoot ? 1 : 0)
        if let literal = headings.first(where: { $0.title.folded == name }) { return literal }
        let words = name.replacingOccurrences(of: "-", with: " ")
        if let slug = headings.first(where: { $0.title.folded == words }) { return slug }
        guard syntheticRoot, let root = items.first else { return nil }
        return [name, words].contains(root.title.folded) ? root : nil
    }

    func location(of item: Item, in text: String) -> Int? {
        guard snapshot.utf8.elementsEqual(text.utf8), blocks.contains(item) else { return nil }
        return offset(of: item)
    }
}
