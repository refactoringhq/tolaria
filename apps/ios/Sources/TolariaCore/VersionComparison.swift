/// A read-only line comparison. A nil result asks the caller to show the full saved version.
struct VersionComparison {
    enum Kind { case added, removed, context }

    struct Row: Identifiable {
        let id: Int
        let kind: Kind
        /// One-based in the previous version for removals and the current version otherwise.
        let line: Int
        let text: String
        let ending: String
    }

    let rows: [Row]

    init?(previous: String, current: String) {
        guard previous.utf8.count <= 256 * 1024, current.utf8.count <= 256 * 1024 else { return nil }
        if previous.utf8.elementsEqual(current.utf8) {
            rows = []
            return
        }
        guard let before = VersionLine.split(previous), let after = VersionLine.split(current),
              let changes = VersionEdits(before: before, after: after) else { return nil }
        rows = changes.rows(before: before, after: after)
    }
}

/// String equality treats canonically equivalent spellings as equal. Compare the original bytes instead.
private struct VersionLine: Equatable {
    let text: Substring
    let ending: String

    static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.ending == rhs.ending && lhs.text.utf8.elementsEqual(rhs.text.utf8)
    }

    static func split(_ source: String) -> [Self]? {
        let bytes = source.utf8
        var lines: [Self] = []
        var start = bytes.startIndex
        while let index = bytes[start...].firstIndex(where: { $0 == 10 || $0 == 13 }) {
            guard lines.count < 2048 else { return nil }
            // String treats CRLF as a single Character.
            let end = source.index(after: index)
            lines.append(Self(text: source[start..<index], ending: String(source[index..<end])))
            start = end
        }
        if start < bytes.endIndex { lines.append(Self(text: source[start...], ending: "")) }
        return lines.count <= 2048 ? lines : nil
    }
}

private struct VersionEdits {
    private var removed = Set<Int>()
    private var added = Set<Int>()

    init?(before: [VersionLine], after: [VersionLine]) {
        let prefix = zip(before, after).prefix { $0 == $1 }.count
        let old = before.dropFirst(prefix)
        let new = after.dropFirst(prefix)
        let suffix = zip(old.reversed(), new.reversed()).prefix { $0 == $1 }.count
        // Bound the quadratic worst case *before* asking Swift for a shortest edit script.
        guard old.count + new.count - 2 * suffix <= 768 else { return nil }
        // A rewrite of long lines with the same prefix can otherwise compare that prefix
        // hundreds of thousands of times. Intern exact bytes once for both sides.
        var tokens: [[UInt8]: Int] = [:]
        func token(_ line: VersionLine) -> Int {
            let key = Array(line.text.utf8) + line.ending.utf8
            if let existing = tokens[key] { return existing }
            let next = tokens.count
            tokens[key] = next
            return next
        }
        let previous = old.dropLast(suffix).map(token)
        let edits = new.dropLast(suffix).map(token).difference(from: previous)
        guard edits.count <= 384 else { return nil }
        for edit in edits {
            switch edit {
            case .remove(let offset, _, _): removed.insert(prefix + offset)
            case .insert(let offset, _, _): added.insert(prefix + offset)
            }
        }
    }

    func rows(before: [VersionLine], after: [VersionLine]) -> [VersionComparison.Row] {
        var result: [VersionComparison.Row] = []
        var old = 0
        var new = 0
        func append(_ kind: VersionComparison.Kind, _ index: Int, _ source: VersionLine) {
            let text = String(source.text)
            result.append(.init(id: result.count, kind: kind, line: index + 1, text: text, ending: source.ending))
        }
        while old < before.count || new < after.count {
            if removed.contains(old) {
                append(.removed, old, before[old])
                old += 1
            } else if added.contains(new) {
                append(.added, new, after[new])
                new += 1
            } else {
                append(.context, new, after[new])
                old += 1
                new += 1
            }
        }
        return result
    }
}
