import Foundation

/// Only inspect a bounded opening excerpt for the list. Reuse the editor's
/// Markdown parser and the reader's local path rules, including wiki embeds.
enum NoteThumbnail {
    static func first(in body: String, path: String, assets: [String]) -> AssetReference? {
        guard !assets.isEmpty else { return nil }
        let excerpt = String(body.prefix(8_192))
        guard excerpt.contains("![") else { return nil }
        let images = MarkdownPictures(in: excerpt, syntax: MarkdownSyntax.tokens(in: excerpt))
        for item in images.items {
            if let file = item.image.resolve(from: path, assets: assets) { return file }
        }
        return nil
    }
}
