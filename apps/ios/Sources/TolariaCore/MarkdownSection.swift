import Foundation

struct SectionProgress: Equatable {
    let completed: Int
    let total: Int

    /// Consume each task once, even in a long outline.
    static func take(_ tasks: inout ArraySlice<MarkdownToken>, in body: NSRange) -> Self? {
        var count = 0
        var checked = 0
        while let task = tasks.first, task.range.location < NSMaxRange(body) {
            tasks.removeFirst()
            guard task.range.location >= body.location else { continue }
            count += 1
            if task.kind == .task(true) { checked += 1 }
        }
        return count == 0 ? nil : Self(completed: checked, total: count)
    }
}

/// Ranges stay in the original UTF-16 document, including its line terminators.
struct MarkdownSection: Equatable {
    let title: String
    let heading: NSRange
    let body: NSRange
    let progress: SectionProgress?

    static func collect(in text: NSString, tokens: [MarkdownToken]) -> [MarkdownSection] {
        let boundaries = tokens.filter { $0.kind == .heading(1) || $0.kind == .heading(2) }
        var tasks = tokens.filter { $0.kind == .task(true) || $0.kind == .task(false) }[...]
        var result: [MarkdownSection] = []
        for (index, item) in boundaries.enumerated() where item.kind == .heading(2) {
            let start = NSMaxRange(text.lineRange(for: item.range))
            let end = index + 1 < boundaries.count ? boundaries[index + 1].range.location : text.length
            let title = text.substring(with: item.content).trimmingCharacters(in: .whitespacesAndNewlines)
            guard !title.isEmpty, start < end else { continue }
            let body = NSRange(location: start, length: end - start)
            let content = text.rangeOfCharacter(from: CharacterSet.whitespacesAndNewlines.inverted,
                                                options: [], range: body)
            guard content.location != NSNotFound else { continue }
            let progress = SectionProgress.take(&tasks, in: body)
            result.append(MarkdownSection(title: title, heading: item.content, body: body, progress: progress))
        }
        return result
    }
}

/// Keep the parser's original line numbers for tasks, equations, tables and navigation.
struct ReadingSections {
    let headings: Set<Int>
    private let rows: [ReadingRow]

    init(_ rows: [ReadingRow]) {
        self.rows = rows
        var controls = Set<Int>()
        for (row, next) in zip(rows, rows.dropFirst()) {
            guard case .heading(2) = row.kind, !Self.boundary(next),
                  !row.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { continue }
            controls.insert(row.line)
        }
        headings = controls
    }

    private static func boundary(_ row: ReadingRow) -> Bool {
        guard case .heading(let level) = row.kind else { return false }
        return level <= 2
    }

    func visible(folding lines: Set<Int>) -> [ReadingRow] {
        guard !lines.isEmpty else { return rows }
        var hidden = false
        return rows.filter { row in
            guard Self.boundary(row) else { return !hidden }
            hidden = headings.contains(row.line) && lines.contains(row.line)
            return true
        }
    }
}
