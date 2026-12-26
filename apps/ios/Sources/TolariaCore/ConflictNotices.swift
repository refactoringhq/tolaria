import Foundation

/// A notice belongs to a live sync result. Restoring history must never replay it.
struct ConflictNotices {
    struct Notice: Equatable, Identifiable {
        let id = UUID()
        let vaultID: String
    }

    private var announced = Set<String>()
    private(set) var pending: Notice?

    mutating func received(in vaultID: String, reviewing: Bool) {
        let first = announced.insert(vaultID).inserted
        if reviewing {
            if pending?.vaultID == vaultID { hide() }
        } else if first {
            pending = Notice(vaultID: vaultID)
        }
    }

    mutating func resolved(in vaultID: String) {
        announced.remove(vaultID)
        if pending?.vaultID == vaultID { hide() }
    }

    mutating func hide() {
        pending = nil
    }

    @discardableResult
    mutating func dismiss(_ notice: Notice) -> Bool {
        guard pending == notice else { return false }
        hide()
        return true
    }
}
