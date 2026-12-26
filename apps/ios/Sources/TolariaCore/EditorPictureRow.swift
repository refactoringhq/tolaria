import Foundation

/// Reserve space once per source paragraph. TextKit keeps the same characters,
/// undo ranges and Find offsets whether a thumbnail is visible or not.
struct EditorPictureRow {
    struct Picture {
        let index: Int
        let range: NSRange
        let label: String
        let file: AssetReference
        let caption: NSRange

        init(_ item: MarkdownPictures.Picture, in document: NSString, file: AssetReference, index: Int) {
            self.file = file
            self.index = index
            range = item.range
            label = item.image.alt.isEmpty ? file.name : item.image.alt
            let encoded = label.replacingOccurrences(of: " ", with: "%20")
            let variants = [label, MarkdownLinkLabel(raw: label).escaped, encoded]
            caption = variants.lazy.map { document.range(of: $0, options: .literal, range: item.range) }
                .first { $0.location != NSNotFound } ?? NSRange(location: item.range.location, length: 0)
        }
    }

    static let height: CGFloat = 172
    static let gap: CGFloat = 8
    let range: NSRange
    private(set) var pictures: [Picture] = []

    static func pixels(for size: CGSize, scale: CGFloat) -> Int {
        let longest = max(size.width, min(size.height, size.width * 1.5))
        return Int(min(768, ceil(longest * scale)))
    }

    static func resolve(_ text: String, syntax: [MarkdownToken], path: String, assets: Set<String>) -> [Self] {
        guard !assets.isEmpty else { return [] }
        let document = text as NSString
        let images = MarkdownPictures(in: text, syntax: syntax)
        var rows: [Self] = []
        var index = 0
        for item in images.items {
            let candidates = AssetReference.candidates(for: item.image.target, from: path)
            guard let match = candidates.first(where: assets.contains),
                  let file = AssetReference(match), file.kind == .image else { continue }
            let line = document.lineRange(for: item.range)
            if rows.last?.range != line { rows.append(Self(range: line)) }
            let picture = Picture(item, in: document, file: file, index: index)
            rows[rows.count - 1].pictures.append(picture)
            index += 1
        }
        return rows
    }

    /// Keep a full touch target. Extra references on exceptionally dense lines
    /// are still editable as links and available in the reader.
    func frames(in region: CGRect) -> [CGRect] {
        guard region.width >= 44, region.height >= 44 else { return [] }
        let capacity = Int((region.width + Self.gap) / (44 + Self.gap))
        let count = min(pictures.count, capacity)
        guard count > 0 else { return [] }
        let stride = (region.width + Self.gap) / CGFloat(count)
        return (0..<count).map { column in
            CGRect(x: region.minX + CGFloat(column) * stride, y: region.minY,
                   width: stride - Self.gap, height: region.height)
        }
    }
}
