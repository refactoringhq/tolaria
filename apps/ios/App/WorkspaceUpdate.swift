import SwiftUI

extension Workspace {
    /// Capture the context before asking for confirmation. A changed channel,
    /// another editor or a return from the background requires fresh consent.
    var updateContext: UpdateHandoff? {
        guard foreground, presented == .settings, !loading, !syncing, failed == nil,
              !hasUnsettledPanel, !hasUnsettledSync, editor?.hasUpdateBlocker != true else { return nil }
        return UpdateHandoff(channel: state.settings.updateChannel, vault: active,
                             editor: editor?.id, visit: settingsVisit)
    }

    private var hasUnsettledPanel: Bool {
        !openPanels.isEmpty || fileAction != nil || linkedAsset != nil || saveAsset != nil
            || pendingCommand != nil || incoming != nil
    }

    private var hasUnsettledSync: Bool {
        gitReview != nil || uploadReview != nil || review != nil || !commitDraft.isEmpty
    }

    func confirmUpdate(_ request: UpdateHandoff, open: @escaping @MainActor () async throws -> Void) {
        guard !busy, request == updateContext, editor?.finishComposition() != false else { return }
        if let input = editor?.tools.editor?.input, input.isFirstResponder {
            guard input.resignFirstResponder() else { return }
        }
        perform("mobile.updates.failed", activity: .preparingUpdate) { [self] in
            try await request.deliver(in: state) {
                guard editor?.hasLiveInput != true, editor?.failed != true else { return nil }
                return updateContext
            } open: {
                try await open()
            }
        }
    }
}

private extension EditorSession {
    var hasUpdateBlocker: Bool {
        inspector || export != nil || deleting || choosingIcon || tools.blockSession != nil || tools.linkSession != nil
    }
}
