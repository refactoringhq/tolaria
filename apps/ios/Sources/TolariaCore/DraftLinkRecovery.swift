import Foundation

/// A destination belongs to one failed save, even when the editor stays open.
struct DraftLinkRecovery {
    private var pending: (session: UUID, link: NoteLink)?

    mutating func remember(_ link: NoteLink, for session: UUID) {
        pending = (session, link)
    }

    /// Capture the destination before flushing. Another failure permits the
    /// same retry, but starting any unrelated operation retires the request.
    mutating func begin(retryFor session: UUID?) -> NoteLink? {
        guard let session, pending?.session == session else {
            pending = nil
            return nil
        }
        return pending?.link
    }

    mutating func finish(saveFailed: Bool, navigationPending: Bool) {
        if !saveFailed || navigationPending { pending = nil }
    }

    mutating func saved() {
        pending = nil
    }
}
