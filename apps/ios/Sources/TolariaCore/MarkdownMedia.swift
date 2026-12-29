import Foundation

/// A path from the vault inventory. Media lookup never downloads or opens a file.
struct MarkdownMedia: Equatable {
    let path: String
    let name: String
    let isImage: Bool
    let markdown: String

    private static let imageTypes: Set<String> = [
        "jpg", "jpeg", "png", "heic", "heif", "gif", "webp", "svg", "avif", "bmp", "tiff", "tif"
    ]
    private static let otherTypes: Set<String> = [
        "pdf", "mov", "mp4", "m4v", "webm", "avi", "mp3", "m4a", "flac", "aac", "wav", "ogg"
    ]
    private static let safe = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~/"))

    init?(_ path: String) {
        self.init(path, from: VaultLinkOrigin(""))
    }

    init?(_ path: String, from origin: VaultLinkOrigin) {
        guard Self.valid(path), Self.valid(path.removingPercentEncoding ?? path) else { return nil }
        let suffix = (path as NSString).pathExtension.lowercased()
        let image = Self.imageTypes.contains(suffix)
        guard image || Self.supportsFile(path, suffix: suffix) else { return nil }
        guard let destination = Self.destination(path, from: origin) else { return nil }
        self.path = path
        isImage = image
        let filename = (path as NSString).lastPathComponent
        name = (filename as NSString).deletingPathExtension.filter { $0 != "[" && $0 != "]" }
        let label = name.isEmpty ? filename : name
        markdown = (image ? "!" : "") + "[\(label)](\(destination))"
    }

    private static func destination(_ path: String, from origin: VaultLinkOrigin) -> String? {
        let link = path.hasPrefix("attachments/") ? path : origin.relativePath(to: path, explicit: true)
        return link.addingPercentEncoding(withAllowedCharacters: safe)
    }

    private static func supportsFile(_ path: String, suffix: String) -> Bool {
        otherTypes.contains(suffix) || path.split(separator: "/").dropLast().contains {
            $0.lowercased() == "attachments"
        }
    }

    private static func valid(_ path: String) -> Bool {
        guard path.rangeOfCharacter(from: .controlCharacters) == nil else { return false }
        guard !path.contains("\\"), !path.contains(":") else { return false }
        return path.split(separator: "/", omittingEmptySubsequences: false).allSatisfy {
            !$0.isEmpty && !$0.hasPrefix(".")
        }
    }

    var choice: MarkdownChoice {
        let file = (path as NSString).lastPathComponent
        let directory = (path as NSString).deletingLastPathComponent
        return MarkdownChoice(trigger: .media, title: file, insertion: markdown, detail: directory, isImage: isImage)
    }
}

struct MarkdownEmoji {
    private struct Entry: Decodable { let name: String }
    private let glyph: String
    private let name: String
    private let normalized: String

    static let catalog: [Self] = {
        guard let url = Bundle.main.url(forResource: "data-by-emoji", withExtension: "json"),
              let data = try? Data(contentsOf: url) else { return [] }
        return (try? decode(data)) ?? []
    }()

    static func decode(_ data: Data) throws -> [Self] {
        let entries = try JSONDecoder().decode([String: Entry].self, from: data)
        return entries.map { Self(glyph: $0.key, name: $0.value.name, normalized: $0.value.name.folded) }
    }

    static func choices(for query: String, in catalog: [Self]) -> [MarkdownChoice] {
        let search = query.replacingOccurrences(of: "_", with: " ")
        let matches = catalog.filter { $0.normalized.contains(search) }
        let ranked = matches.map { (item: $0, rank: $0.rank(search)) }
        let sorted = ranked.sorted {
            if $0.rank != $1.rank { return $0.rank < $1.rank }
            return $0.item.name.localizedStandardCompare($1.item.name) == .orderedAscending
        }
        return sorted.prefix(80).map {
            let item = $0.item
            return MarkdownChoice(trigger: .emoji, title: item.glyph, insertion: item.glyph, detail: item.name)
        }
    }

    private func rank(_ query: String) -> Int {
        if normalized == query { return 0 }
        let words = normalized.split { !$0.isLetter && !$0.isNumber }
        if words.contains(Substring(query)) { return 1 }
        if words.contains(where: { $0.hasPrefix(query) }) { return 2 }
        return normalized.hasPrefix(query) ? 3 : 4
    }
}
