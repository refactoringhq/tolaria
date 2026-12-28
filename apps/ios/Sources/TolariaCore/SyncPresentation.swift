import Foundation

/// A success timestamp is historical. It never proves that the current state is backed up.
enum SyncPresentation: String {
    case unavailable = "mobile.sync.unavailable"
    case never = "mobile.sync.never"
    case pending = "mobile.sync.pending"
    case committed = "mobile.git.localCommit"
    case conflict = "mobile.sync.conflict"
    case failed = "status.sync.failed"
    case authentication = "mobile.sync.authentication"
    case saveFailed = "mobile.vaults.saveFailed"
    case localOnly = "mobile.vaults.localOnly"
    case synced = "status.sync.synced"

    static func snapshot(_ record: SyncRecord?, available: Bool) -> Self {
        guard available else { return .unavailable }
        return record?.presentation ?? .never
    }

    var symbol: String {
        switch self {
        case .unavailable, .conflict, .failed, .authentication, .saveFailed: "exclamationmark.icloud"
        case .localOnly: "icloud.slash"
        case .pending, .committed: "icloud.and.arrow.up"
        case .never: "icloud"
        case .synced: "checkmark.icloud"
        }
    }

    var needsAttention: Bool {
        [.unavailable, .conflict, .failed, .authentication, .saveFailed, .localOnly].contains(self)
    }
}

extension SyncRecord {
    var presentation: SyncPresentation {
        switch status {
        case .saveFailed: .saveFailed
        case .diverged: .conflict
        case .failed, .pending, .committed: outstandingWork
        default: delivery
        }
    }

    // Pending edits and local commits can coexist with a paused transfer.
    private var outstandingWork: SyncPresentation {
        if error == .authentication { return .authentication }
        if status == .failed || error == .local { return .failed }
        return status == .committed ? .committed : .pending
    }

    private var delivery: SyncPresentation {
        if phase != nil || !pendingPaths.isEmpty || status == .pending { return .pending }
        if !localOnlyPaths.isEmpty || status == .local { return .localOnly }
        guard status == .synced, lastSuccess != nil else { return .never }
        return .synced
    }
}
