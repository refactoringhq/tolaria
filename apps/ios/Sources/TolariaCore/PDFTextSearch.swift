import Foundation

/// Search one page at a time. Only UTF-16 offsets travel back to the displayed PDF.
struct PDFTextSearch: Sendable {
    struct Hit: Equatable, Sendable {
        let page: Int
        let range: NSRange
    }

    private let term: String
    private let page: Int
    private let previous: Hit?

    init?(query: String, from page: Int, after previous: Hit? = nil) {
        term = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !term.isEmpty else { return nil }
        self.page = page
        self.previous = previous
    }

    func next(pageCount: Int, load: (Int) throws -> String?) rethrows -> Hit? {
        guard pageCount > 0, (0..<pageCount).contains(page) else { return nil }
        if let previous, previous.page == page,
           let hit = match(try load(page), on: page, from: NSMaxRange(previous.range)) { return hit }
        // Start on the following page, then wrap back to the visible page.
        var index = page
        for _ in 0..<pageCount {
            index = (index + 1) % pageCount
            if let hit = match(try load(index), on: index, from: 0) { return hit }
        }
        return nil
    }

    private func match(_ text: String?, on page: Int, from offset: Int) -> Hit? {
        guard let source = text as NSString?, offset < source.length else { return nil }
        let range = source.range(of: term, options: .caseInsensitive, range: NSRange(offset..<source.length))
        return range.location == NSNotFound ? nil : Hit(page: page, range: range)
    }
}
