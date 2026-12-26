import Foundation

struct PaletteEntry: Sendable {
    private let title: String
    private let context: String

    init(_ title: String, group: String, keywords: [String] = []) {
        self.title = title.folded
        context = ([group] + keywords).joined(separator: " ").folded
    }

    private func rank(_ query: String, words: [Substring]) -> Int? {
        if title == query { return 0 }
        if title.hasPrefix(query) { return 1 }
        if title.contains(query) { return 2 }
        if words.allSatisfy({ title.contains($0) }) { return 3 }
        let combined = title + " " + context
        return words.allSatisfy { combined.contains($0) } ? 4 : nil
    }

    static func ranked(_ entries: [Self], for input: String) -> [Int] {
        let query = input.folded
        if query.isEmpty { return Array(entries.indices) }
        let words = query.split(whereSeparator: \.isWhitespace)
        var buckets = Array(repeating: [Int](), count: 5)
        for (index, entry) in entries.enumerated() {
            if let rank = entry.rank(query, words: words) {
                buckets[rank].append(index)
            }
        }
        return buckets.flatMap { $0 }
    }

    static func step(_ current: Int?, by offset: Int, count: Int) -> Int? {
        guard count > 0 else { return nil }
        guard let current else { return 0 }
        return min(max(current + offset, 0), count - 1)
    }
}
