import Foundation

/// A picked path is stronger than typed text. Require the exact same file and
/// serialized fragment to resolve when selecting it and again just before Save.
struct MarkdownNoteTarget {
    var path: String { request.path }
    var wiki: Bool { request.wiki }
    let destination: String
    private let request: Request

    init?(path: String, source: String, wiki: Bool, suffix: String, in links: NeighborhoodLinks) {
        guard suffix.isEmpty || suffix.hasPrefix("#"),
              !suffix.contains(where: { $0.isNewline || "[]|<>".contains($0) }),
              NoteLink(vault: "link", path: path) != nil else { return nil }
        let request = Request(path: path, source: source, wiki: wiki, suffix: suffix)
        for candidate in request.candidates {
            guard let spelling = Self.escaped(candidate, wiki: wiki) else { continue }
            let target = Self(request, spelling: spelling)
            if target.matches(links) {
                self = target
                return
            }
        }
        return nil
    }

    private struct Request {
        let path: String
        let source: String
        let wiki: Bool
        let suffix: String

        var candidates: [String] {
            if wiki { return [path.wikilinkPath, path] }
            return [VaultLinkOrigin(source).relativePath(to: path, explicit: true)]
        }

        func identifies(_ note: Note, reference: DocumentReference) -> Bool {
            !note.archived && note.path.utf8.elementsEqual(path.utf8)
                && reference.suffix.utf8.elementsEqual(suffix.utf8)
        }
    }

    private init(_ request: Request, spelling: String) {
        self.request = request
        destination = spelling + request.suffix
    }

    func matches(_ links: NeighborhoodLinks) -> Bool {
        let target = destination.navigationTarget(wiki: wiki)
        let reference = DocumentReference(destination, wiki: wiki ? links.library : nil)
        guard let note = links.destinationForReading(target, from: request.source)?.note else { return false }
        return request.identifies(note, reference: reference)
    }

    /// A chosen Markdown path may ascend to another folder in this vault.
    /// Never authorize free-form traversal just because a link picker is open.
    static func relative(_ destination: String, from source: String, in links: NeighborhoodLinks) -> Self? {
        guard destination.hasPrefix("../"),
              let note = links.destinationForReading(destination, from: source)?.note else { return nil }
        let suffix = DocumentReference(destination, wiki: nil).suffix
        guard let choice = Self(path: note.path, source: source, wiki: false, suffix: suffix, in: links),
              choice.destination.utf8.elementsEqual(destination.utf8) else { return nil }
        return choice
    }

    private static func escaped(_ path: String, wiki: Bool) -> String? {
        let safe = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: wiki ? "-._~/ " : "-._~/"))
        return path.addingPercentEncoding(withAllowedCharacters: safe)
    }
}
