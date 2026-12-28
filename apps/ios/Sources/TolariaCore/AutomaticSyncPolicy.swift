import Foundation

/// An automatic transfer must not replace the note under a modal editor.
struct SyncInteraction {
    let hasPanel: Bool
    let editingForm: Bool
    let choosingFile: Bool

    var defersTransfer: Bool { hasPanel || editingForm || choosingFile }
}

/// When a transfer already owns the disk, let it finish and update the
/// library. Only the original editor may apply the postponed refresh.
struct DeferredEditorRefresh {
    private var waiting: UUID?

    mutating func deferUntilDismissal(_ session: UUID) {
        waiting = session
    }

    mutating func resume(_ session: UUID?, blocked: Bool) -> Bool {
        guard let waiting, !blocked else { return false }
        self.waiting = nil
        return session == waiting
    }
}

extension SyncHistory {
    func allowsAutomaticSync(in vaultID: String) -> Bool {
        guard available else { return false }
        return records[vaultID]?.allowsAutomaticSync ?? true
    }
}

extension SyncRecord {
    var allowsAutomaticSync: Bool {
        guard status != .diverged, status != .saveFailed else { return false }
        switch error {
        case .conflict, .authentication, .local: return false
        case .retry, nil: return true
        }
    }
}

extension SyncSchedule {
    func shouldContinue(_ record: SyncRecord) -> Bool {
        guard idle != nil, record.allowsAutomaticSync else { return false }
        return !record.pendingPaths.isEmpty || record.status == .committed || record.error == .retry
    }
}

extension SyncRecord.Failure {
    static func folder(_ error: Error) -> Self {
        if case LinkedWorkspaceError.conflict = error { return .conflict }
        if case WorkspaceFileError.coordinationFailed = error { return .retry }
        if let network = error as? URLError { return networkFailure(network.code) }
        let failure = error as NSError
        if let cause = failure.userInfo[NSUnderlyingErrorKey] as? URLError { return networkFailure(cause.code) }
        return .local
    }

    private static func networkFailure(_ code: URLError.Code) -> Self {
        switch code {
        case .notConnectedToInternet, .timedOut, .cannotFindHost, .cannotConnectToHost,
             .networkConnectionLost, .dnsLookupFailed, .resourceUnavailable: .retry
        default: .local
        }
    }
}
