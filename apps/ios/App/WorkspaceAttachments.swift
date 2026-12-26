import Foundation

extension Workspace {
    func receiveAttachment(_ result: FileSelection, from request: AttachmentRequest) {
        guard let editor, editor.id == request.editor, active == request.vault else { return }
        switch result {
        case .cancelled: return
        case .failed: failed = "mobile.native.error"
        case .selected(let url):
            guard !busy, !syncing, !editor.hasConflict, editor.finishComposition() else {
                failed = "mobile.native.error"
                return
            }
            perform("mobile.native.error") { [self] in
                try await attach(url, request: request, to: editor)
            }
        }
    }

    private func attach(_ url: URL, request: AttachmentRequest, to session: EditorSession) async throws {
        guard editor === session, session.suspended, active == request.vault,
              request.insertion.matches(session.text, raw: session.raw) else {
            throw WorkspaceFileError.externalChange
        }
        let protection = try await attachmentProtection(for: session.note.path, in: request.vault)
        guard editor === session else { throw WorkspaceFileError.externalChange }
        let target = AttachmentRequest.Destination(
            vault: active, editor: session.id, text: session.text, raw: session.raw
        )
        let imported = try await request.copy(url, into: target, protectingWith: protection)
        try await request.finish(imported, in: active) { path in
            markChanged([path])
        } insert: { markup in
            guard editor === session else { throw WorkspaceFileError.externalChange }
            try await session.insert(markup, at: request.insertion)
        } refresh: {
            try await reload()
        }
    }
}
