import Foundation

/// Device preferences. Toggling these never edits a vault or its shared Inbox configuration.
struct WritingWorkflow {
    enum Step: Equatable {
        case list
        case note(String)
    }

    private let defaults: UserDefaults
    let organizeKey: String
    let advanceKey: String

    init(vault: String, defaults: UserDefaults = .standard) {
        self.defaults = defaults
        organizeKey = "tolaria.writing.\(vault).organizeExplicitly"
        advanceKey = "tolaria.writing.\(vault).advanceAfterFiling"
    }

    var organizeExplicitly: Bool {
        get { defaults.object(forKey: organizeKey) as? Bool ?? true }
        nonmutating set { defaults.set(newValue, forKey: organizeKey) }
    }

    var advanceAfterFiling: Bool {
        get { defaults.bool(forKey: advanceKey) }
        nonmutating set { defaults.set(newValue, forKey: advanceKey) }
    }

    func filesNewNote(in scope: CollectionScope) -> Bool {
        guard !organizeExplicitly else { return false }
        switch scope {
        case .inbox, .archive, .neighborhood: return false
        case .folder, .type, .view, .favorites, .all: return true
        }
    }

    /// Take the visible successor before the optimistic edit removes this row.
    /// A filtered-out note has no position. Never wrap to an earlier note.
    func afterFiling(_ path: String, tablet: Bool, visible: @autoclosure () -> [Note]) -> Step? {
        guard advanceAfterFiling else { return tablet ? nil : .list }
        let rows = visible()
        guard let index = rows.firstIndex(where: { $0.path == path }) else { return nil }
        let next = rows.index(after: index)
        return next < rows.endIndex ? .note(rows[next].path) : .list
    }
}
