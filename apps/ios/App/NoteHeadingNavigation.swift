import SwiftUI

extension Workspace {
    func openDocument(_ target: DocumentDestination, from source: EditorSession) {
        guard editor === source else { return }
        guard let fragment = target.fragment else { return open(target.note, linked: true) }
        if target.note.path == source.note.path && !busy {
            source.tools.requestHeading(fragment)
            return
        }
        guard let vault = active else { return }
        let links = VaultLinks(catalog.vaults)
        let slug = links.slug(for: vault)
        guard (try? links.resolve(slug)) == vault,
              let url = NoteLink(vault: slug, path: target.note.path, fragment: fragment)?.url else {
            failed = "mobile.native.linkUnavailable"
            return
        }
        // Keep the initiating session through a deferred save, failure or superseding navigation.
        receive(url, from: source)
    }

    func retryHeading(_ link: NoteLink) {
        guard let vault = active, (try? VaultLinks(catalog.vaults).resolve(link.vault)) == vault,
              incoming == nil, !listRequests.hasPendingNavigation, let url = link.url else { return }
        if let source = link.sourceSession, source != editor?.id { return }
        receive(url, from: link.sourceSession == nil ? nil : editor)
    }
}

struct HeadingRequest {
    let id = UUID()
    let fragment: String
    let path: String
    let text: String
}

extension NoteEditorTools {
    func requestHeading(_ fragment: String) {
        guard let session else { return }
        session.reading = false
        headingRequest = HeadingRequest(fragment: fragment, path: session.note.path, text: session.text)
    }

    func followHeading(in model: Workspace) async {
        guard let request = headingRequest else { return }
        defer {
            if !Task.isCancelled, headingRequest?.id == request.id { headingRequest = nil }
        }
        guard await inputReady(), let outline = await loadOutline(), current(request, in: model) else { return }
        guard let item = outline.heading(for: request.fragment) else {
            if model.failed == nil { model.failed = "mobile.native.linkUnavailable" }
            return
        }
        _ = jump(to: item, in: outline)
    }

    // A cold URL launch can install the destination session before its TextKit view is in the window.
    private func inputReady() async -> Bool {
        for _ in 0..<40 {
            guard !Task.isCancelled else { return false }
            if let input = editor?.input, input.window != nil, !input.bounds.isEmpty { return true }
            try? await Task.sleep(for: .milliseconds(25))
        }
        return false
    }

    private func current(_ request: HeadingRequest, in model: Workspace) -> Bool {
        guard !Task.isCancelled, headingRequest?.id == request.id, let session, session === model.editor,
              model.incoming == nil, !model.listRequests.hasPendingNavigation, !session.reading else { return false }
        return session.note.path == request.path && session.text.utf8.elementsEqual(request.text.utf8)
    }
}
