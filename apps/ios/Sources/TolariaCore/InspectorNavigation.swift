import Foundation

/// A visit belongs to one Properties presentation. Keep only the path until
/// dismissal so a replaced or removed note is never opened from a stale row.
final class InspectorNavigation {
    struct Source: Equatable {
        let vault: String
        let editor: UUID
        let collection: UUID
    }

    enum Action { case linked, neighborhood }

    private struct Request {
        let source: Source
        let path: String
        let action: Action
    }

    private var pending: Request?

    func request(_ action: Action, path: String, from source: Source) {
        guard pending == nil else { return }
        pending = Request(source: source, path: path, action: action)
    }

    func dismissed(from source: Source?, in library: Library) -> (action: Action, note: Note)? {
        defer { pending = nil }
        guard let pending, pending.source == source, let note = library[pending.path] else { return nil }
        return (pending.action, note)
    }
}
