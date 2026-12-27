import Foundation

/// Only inspect a bounded opening excerpt for the list. Reuse the editor's
/// Markdown parser and the reader's local path rules, including wiki embeds.
enum NoteThumbnail {
    private static let limit = 8_192

    struct Request: Equatable {
        let note: Note
        let vault: Vault?
        let revision: UUID

        // During a move the old path briefly stays on screen after leaving the library.
        func matches(_ current: Self, departing: Bool) -> Bool {
            vault == current.vault && note == current.note && (revision == current.revision || departing)
        }
    }

    static func mayHavePicture(in body: String) -> Bool {
        body.prefix(limit).contains("![")
    }

    static func first(in body: String, path: String, assets: [String]) -> AssetReference? {
        guard !assets.isEmpty else { return nil }
        let excerpt = String(body.prefix(limit))
        guard excerpt.contains("![") else { return nil }
        let images = MarkdownPictures(in: excerpt, syntax: MarkdownSyntax.tokens(in: excerpt))
        for item in images.items {
            if let file = item.image.resolve(from: path, assets: assets) { return file }
        }
        return nil
    }
}
