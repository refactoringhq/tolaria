import SwiftUI

extension Workspace {
    func receive(_ url: URL, from source: EditorSession? = nil) {
        if let source, source !== editor { return }
        incoming = NoteLink(url: url)
        incoming?.sourceSession = source?.id
        if incoming != nil { cancelNoteSelection() }
        if !loading { processIncomingLink() }
    }

    private var canOpenLink: Bool {
        !loading && startupFailure == nil && store != nil && !busy
            && presented == nil && fileAction == nil && linkedAsset == nil && openPanels.isEmpty
            && editor?.tools.editingForm != true
    }

    func processIncomingLink() {
        resumeEditorRefresh()
        guard canOpenLink, let link = incoming, failedWrite == nil, listRequests.writes.isEmpty else { return }
        if let source = link.sourceSession, source != editor?.id {
            incoming = nil
            return
        }
        guard editor?.finishComposition() != false else { return }
        incoming = nil
        perform(VaultLinkError.unavailableVault.rawValue, reading: NoteReadRequest(), destination: link) { [self] in
            await followDestination(link)
        }
    }

    func phaseChanged(_ phase: ScenePhase) {
        foreground = phase == .active
        if foreground {
            if !busy, let editor {
                editor.flushIfPending { [weak self] in self?.resumeEditorRefresh() }
            } else {
                resumeEditorRefresh()
            }
            scheduleIdle(after: 1)
            return
        }
        idle?.cancel()
        if phase == .background { saveAsset?() }
        background.begin(in: self)
    }
}
