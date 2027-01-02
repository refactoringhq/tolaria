import Foundation
import Observation

/// An outstanding read, retry, or deferred attachment carries only this ticket.
/// Clearing history invalidates it and discards the associated search text.
struct QuickFindVisit: Equatable, Sendable {
    fileprivate let id = UUID()
}

@MainActor @Observable
final class QuickFindHistory {
    private static let key = "tolaria.privacy.rememberSearches"
    private let defaults: UserDefaults
    private(set) var enabled: Bool
    private var entries = SearchRecents()
    private var sources: [String: String] = [:]
    private var pending: (visit: QuickFindVisit, query: String)?

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        enabled = defaults.object(forKey: Self.key) == nil || defaults.bool(forKey: Self.key)
    }

    var canClear: Bool { pending != nil || !entries.paths.isEmpty }

    func setEnabled(_ value: Bool) {
        guard value != enabled else { return }
        clear()
        enabled = value
        defaults.set(value, forKey: Self.key)
    }

    func clear() {
        pending = nil
        entries = SearchRecents()
        sources = [:]
    }

    /// The workspace only completes the latest note or attachment selection.
    func begin(_ query: String = "", eligible: Bool = true) -> QuickFindVisit {
        let visit = QuickFindVisit()
        pending = enabled && eligible ? (visit, query) : nil
        return visit
    }

    func finish(_ visit: QuickFindVisit, path: String?) {
        guard let selection = pending, selection.visit == visit else { return }
        pending = nil
        guard enabled, let path else { return }
        entries.remember(query: selection.query, path: path)
        let term = selection.query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !term.isEmpty else { return }
        sources[term] = path
        sources = sources.filter { entries.queries.contains($0.key) }
    }

    func queries(in library: Library) -> [String] {
        guard enabled else { return [] }
        return entries.queries.filter { term in
            guard let path = sources[term] else { return false }
            return destination(path, in: library) != nil
        }
    }

    func destinations(in library: Library, within paths: Set<String>? = nil,
                      archived: Bool = false) -> [NoteLink.Destination] {
        if paths != nil || archived {
            return library.destinations("", recent: SearchRecents(), within: paths, archived: archived)
        }
        // An empty history must stay empty, even when the library has recent edits.
        guard enabled else { return [] }
        return entries.paths.compactMap { destination($0, in: library) }
    }

    private func destination(_ path: String, in library: Library) -> NoteLink.Destination? {
        if let note = library[path] { return note.archived ? nil : .note(note) }
        return library.fileSearch[path].map(NoteLink.Destination.asset)
    }
}
