import Foundation

struct DraftWrite {
    let token = UUID()
    let path: String
    let content: String
    let expected: String
}

struct DraftBuffer {
    private(set) var path: String
    var text: String
    private var persisted: String
    private var bodyBoundary: MarkdownDocument
    private var originalSource: String
    private var pending: UUID?
    private var retry: DraftWrite?

    init(path: String, original: String) {
        self.path = path
        text = original
        persisted = original
        bodyBoundary = MarkdownDocument(original)
        originalSource = original
    }

    // A filename-only move preserves live edits and the last bound frontmatter.
    mutating func relocate(to destination: String, expecting source: String) -> Bool {
        guard pending == nil, retry == nil, persisted.utf8.elementsEqual(source.utf8) else { return false }
        path = destination
        return true
    }

    // A published move may also have rewritten links. Reuse an editing session
    // only when the new snapshot still describes the exact same document.
    mutating func followRename(from original: Note, to renamed: Note) -> Bool {
        guard !dirty, path.utf8.elementsEqual(original.path.utf8),
              path.isMarkdownPath, renamed.path.isMarkdownPath,
              original.source.utf8.elementsEqual(renamed.source.utf8) else { return false }
        let folder = (path as NSString).deletingLastPathComponent
        let destination = (renamed.path as NSString).deletingLastPathComponent
        guard folder.utf8.elementsEqual(destination.utf8) else { return false }
        return relocate(to: renamed.path, expecting: original.source)
    }

    // Only a mode or property edit can move the boundary while a body editor is on screen.
    mutating func rebindBody() {
        bodyBoundary = MarkdownDocument(text)
        originalSource = text
    }

    func sourceForBody(_ body: String) -> String {
        if body.utf8.elementsEqual(bodyBoundary.body.utf8) { return originalSource }
        return bodyBoundary.replacingBody(body)
    }

    // A linked folder preview can be ahead of the list at the same path.
    func represents(_ request: Note, displaying note: Note) -> Bool {
        guard request.path == path, note.path == path else { return false }
        let source = request.source.utf8
        return source.elementsEqual(note.source.utf8) || source.elementsEqual(persisted.utf8)
    }

    func owns(_ pending: WorkspaceTextRecord) -> Bool {
        guard let retry, pending.identifier == retry.token.uuidString,
              pending.entries.count == 1, let entry = pending.entries.first else { return false }
        let expected = textRecoveryDigest(Data(retry.expected.utf8))
        return entry.path == path && entry.before == expected && entry.content == Data(retry.content.utf8)
    }

    var retryToken: UUID? { retry?.token }

    var dirty: Bool { retry != nil || !text.utf8.elementsEqual(persisted.utf8) }

    mutating func prepare() -> DraftWrite? {
        guard pending == nil, dirty else { return nil }
        let write = retry ?? DraftWrite(path: path, content: text, expected: persisted)
        pending = write.token
        return write
    }

    mutating func finish(_ write: DraftWrite, success: Bool) {
        guard pending == write.token else { return }
        retry = success ? nil : write
        if success { persisted = write.content }
        pending = nil
    }
}
