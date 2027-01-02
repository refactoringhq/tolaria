import Foundation

/// A snapshot identity includes each input that can change visible results.
struct QuickFindRequest: Sendable, Equatable {
    let text: String
    let revision: UUID
    let archived: Bool
    let paths: Set<String>?

    var explicit: Bool { !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    func indexed(in library: Library) throws -> QuickFindResults {
        try Task.checkCancellation()
        let matches = library.destinations(text, recent: SearchRecents(), within: paths, archived: archived)
        try Task.checkCancellation()
        let complete = matches.count >= QuickFindRanking.limit || !explicit
        return QuickFindResults(request: self, matches: matches, complete: complete)
    }
}

/// Keep exact, prefix, fuzzy and snippet matches in their existing order.
/// Only fill spare slots with deeper matches, newest note first.
struct QuickFindResults: Sendable {
    let request: QuickFindRequest
    private(set) var matches: [NoteLink.Destination]
    private(set) var complete: Bool
    private(set) var excerpts: [String: String] = [:]

    func includingBodies(in library: Library) throws -> Self {
        try Task.checkCancellation()
        guard !complete else { return self }
        var result = self
        var seen = Set(matches.map(\.path))
        let term = request.text.trimmingCharacters(in: .whitespacesAndNewlines)
        for note in library.notes {
            try Task.checkCancellation()
            guard note.archived == request.archived, let body = note.previewBody,
                  request.paths?.contains(note.path) != false, seen.insert(note.path).inserted,
                  let excerpt = Self.excerpt(in: body, matching: term) else { continue }
            result.matches.append(.note(note))
            result.excerpts[note.path] = excerpt
            if result.matches.count == QuickFindRanking.limit { break }
        }
        try Task.checkCancellation()
        result.complete = true
        return result
    }

    private static func excerpt(in body: String, matching term: String) -> String? {
        let options: String.CompareOptions = [.diacriticInsensitive, .caseInsensitive]
        guard let hit = body.range(of: term, options: options, locale: Locale(identifier: "en_US_POSIX")) else {
            return nil
        }
        let start = body.index(hit.lowerBound, offsetBy: -22, limitedBy: body.startIndex) ?? body.startIndex
        let end = body.index(hit.lowerBound, offsetBy: 106, limitedBy: body.endIndex) ?? body.endIndex
        let fragment = body[start..<end].split(whereSeparator: \.isWhitespace).joined(separator: " ")
        return (start == body.startIndex ? "" : "…") + fragment + (end == body.endIndex ? "" : "…")
    }
}

/// Keep the leading candidates in order while scanning. Cancelling never
/// leaves a large accumulated array to sort before the worker can return.
struct QuickFindRanking {
    static let limit = 16
    private var matches: [SearchMatch] = []
    var top: ArraySlice<SearchMatch> { matches[...] }

    init?(files: [SearchMatch]) {
        for file in files {
            guard !Task.isCancelled else { return nil }
            insert(file)
        }
    }

    mutating func insert(_ match: SearchMatch) {
        if matches.count == Self.limit, let last = matches.last, !SearchMatch.precedes(match, last) { return }
        let slot = matches.firstIndex { SearchMatch.precedes(match, $0) } ?? matches.count
        matches.insert(match, at: slot)
        if matches.count > Self.limit { matches.removeLast() }
    }
}

/// Arrow keys can arrive before either background pass. Resolve the requested
/// index only in the same snapshot. Clamp it once all results have arrived.
struct QuickFindNavigation {
    private var target: QuickFindRequest?
    private var index: Int?
    private var submitted = false

    mutating func reset(for request: QuickFindRequest) {
        guard request != target else { return }
        target = request
        index = nil
        submitted = false
    }

    func cursor(for request: QuickFindRequest) -> Int? {
        request == target ? index : nil
    }

    mutating func select(_ index: Int?, for request: QuickFindRequest) {
        reset(for: request)
        self.index = index
    }

    mutating func submit(_ request: QuickFindRequest) {
        reset(for: request)
        submitted = true
    }

    mutating func resolve(_ request: QuickFindRequest, count: Int, complete: Bool) -> Int? {
        guard request == target else { return nil }
        if complete, let index { self.index = count == 0 ? nil : min(index, count - 1) }
        guard submitted, complete || (index ?? 0) < count else { return nil }
        submitted = false
        return count == 0 ? nil : index ?? 0
    }
}
