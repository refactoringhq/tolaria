import Foundation
import Observation

struct AssetReference: Identifiable, Hashable, Sendable {
    enum Kind: Sendable { case text, image, pdf, binary }

    let path: String
    let kind: Kind
    var id: String { path }
    var name: String { (path as NSString).lastPathComponent }
    var folder: String { (path as NSString).deletingLastPathComponent }
    var metadata: Bool {
        path.hasPrefix("views/") || path.hasPrefix("layouts/") || SavedView.isBase(path)
    }

    init?(_ path: String) {
        guard Self.valid(path), !path.isMarkdownPath else { return nil }
        let suffix = (path as NSString).pathExtension.lowercased()
        self.path = path
        kind = Self.classify(suffix, filename: (path as NSString).lastPathComponent.lowercased())
    }

    /// Resolve only against the active vault's inventory. File URLs and URL schemes are never candidates.
    static func resolve(_ link: String, from note: String?, assets: [String]) -> AssetReference? {
        let paths = candidates(for: link, from: note)
        guard let match = paths.first(where: { assets.contains($0) }) else { return nil }
        return AssetReference(match)
    }

    /// Tolaria writes attachments/ paths from the vault root. Explicit ./ and
    /// ../ links stay relative to the document, even in a folder with copies.
    static func candidates(for link: String, from note: String?) -> [String] {
        let wiki = link.hasPrefix("[[") && link.hasSuffix("]]")
        let target = wiki ? String(link.dropFirst(2).dropLast(2)) : destination(link)
        let local = target.hasPrefix("./")
        let path = local ? String(target.dropFirst(2)) : target
        let options = spellings(of: path)
        let relative = options.compactMap { resolved($0, from: note) }
        if local { return relative }
        let root = options.filter(valid)
        let portable = wiki || options.first?.hasPrefix("attachments/") == true
        return portable ? root + relative : relative + root
    }

    private static func spellings(of path: String) -> [String] {
        let bare = String(path.prefix { $0 != "?" && $0 != "#" })
        let decoded = bare.removingPercentEncoding ?? bare
        let parents = bare.components(separatedBy: "../").count
        guard decoded.components(separatedBy: "../").count == parents else { return [] }
        return decoded == bare ? [bare] : [decoded, bare]
    }

    private static func resolved(_ path: String, from note: String?) -> String? {
        guard let note, valid(note) else { return nil }
        var parent = Array(note.split(separator: "/").dropLast())
        var rest = path[...]
        while rest.hasPrefix("../") {
            guard parent.popLast() != nil else { return nil }
            rest = rest.dropFirst(3)
        }
        guard valid(String(rest)) else { return nil }
        return (parent + [rest]).joined(separator: "/")
    }

    private static func destination(_ link: String) -> String {
        let value = link.trimmingCharacters(in: .whitespacesAndNewlines)
        if value.first == "<", let end = value.firstIndex(of: ">") {
            return String(value[..<end].dropFirst())
        }
        let title = #"\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')$"#
        return value.replacingOccurrences(of: title, with: "", options: .regularExpression)
    }

    func draft(data: Data) -> DraftBuffer? {
        guard kind == .text, !metadata, !data.contains(0),
              let text = String(data: data, encoding: .utf8) else { return nil }
        return DraftBuffer(path: path, original: text)
    }

    fileprivate static func valid(_ path: String) -> Bool {
        guard componentsAreSafe(path) else { return false }
        var current = path
        for _ in 0..<4 {
            guard let next = current.removingPercentEncoding, next != current else { return true }
            guard componentsAreSafe(next) else { return false }
            current = next
        }
        return current.removingPercentEncoding == current
    }

    private static func componentsAreSafe(_ path: String) -> Bool {
        guard path.rangeOfCharacter(from: .controlCharacters) == nil,
              !path.contains(":"), !path.contains("\\") else { return false }
        return path.split(separator: "/", omittingEmptySubsequences: false).allSatisfy {
            !$0.isEmpty && !$0.hasPrefix(".")
        }
    }

    private static func classify(_ suffix: String, filename: String) -> Kind {
        if suffix == "pdf" { return .pdf }
        if imageTypes.contains(suffix) { return .image }
        if textTypes.contains(suffix) || textNames.contains(filename) { return .text }
        return .binary
    }

    // Only decode local raster data. HTML is shown as literal text and active SVG content stays opaque.
    private static let imageTypes: Set<String> = [
        "jpg", "jpeg", "png", "heic", "heif", "gif", "webp", "avif", "bmp", "tiff", "tif"
    ]

    private static let textNames: Set<String> = [
        "brewfile", "dockerfile", "gemfile", "makefile", "procfile", "rakefile"
    ]
    private static let textTypes: Set<String> = [
        "base", "bash", "bat", "c", "cfg", "clj", "cmd", "conf", "cpp", "css", "csv", "dockerfile", "editorconfig",
        "el", "env", "erl",
        "ex", "exs", "fish", "gitignore", "go", "graphql", "h", "hcl", "hpp", "hs", "htm", "html", "ini",
        "java", "jl", "js", "json", "jsx", "kt", "less", "lisp", "lua", "makefile", "mdx",
        "ml", "nix", "properties", "ps1", "py", "r", "rb", "rs", "scss", "sh", "sql", "svelte",
        "swift", "tf", "toml", "ts", "tsx", "txt", "vim", "vue", "xml", "yaml", "yml", "zig", "zsh"
    ]
}

/// Use the same folder rules when inserting a file and when rebasing a link after a move.
struct VaultLinkOrigin {
    private let folder: ArraySlice<Substring>

    init(_ path: String) {
        // A note without a valid relative base can only resolve files from the vault root.
        folder = AssetReference.valid(path) ? path.split(separator: "/").dropLast() : []
    }

    func relativePath(to target: String, explicit: Bool = false) -> String {
        guard !folder.isEmpty else { return target }
        var source = folder
        var path = target.split(separator: "/")[...]
        while let first = source.first, path.first == first {
            source.removeFirst()
            path.removeFirst()
        }
        let suffix = path.joined(separator: "/")
        if !source.isEmpty { return String(repeating: "../", count: source.count) + suffix }
        return explicit || suffix.hasPrefix("attachments/") ? "./" + suffix : suffix
    }
}

extension Note {
    var displaysAsSheet: Bool {
        let value = field("_display") ?? field("_format")
        return value?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "sheet"
    }
}

@MainActor @Observable
final class LiteralFileWriter {
    private var draft: DraftBuffer
    private let format: LiteralFileFormat
    private var requested: String?
    private(set) var savedText: String

    var path: String { draft.path }

    init(_ draft: DraftBuffer) {
        self.draft = draft
        let format = LiteralFileFormat(draft.text)
        self.format = format
        savedText = format.text
    }

    func request(_ text: String) {
        requested = text
    }

    func flush(_ persist: (DraftWrite) async throws -> Void) async throws {
        // The workspace holds one operation slot. A second background event can
        // replace the pending text while the current write is suspended.
        defer { requested = nil }
        while let submitted = requested {
            requested = nil
            var snapshot = draft
            snapshot.text = format.source(submitted)
            guard let write = snapshot.prepare() else { return }
            try Task.checkCancellation()
            try await persist(write)
            snapshot.finish(write, success: true)
            draft = snapshot
            savedText = submitted
        }
    }
}

/// Keep the byte-order mark and the file's line convention outside of UITextView.
struct LiteralFileFormat {
    let text: String
    private let original: String
    private let bom: String
    private let ending: String

    init(_ source: String) {
        original = source
        bom = source.first == "\u{FEFF}" ? "\u{FEFF}" : ""
        let body = String(source.dropFirst(bom.count))
        let separators = Set(body.filter { $0 == "\r\n" || $0 == "\r" || $0 == "\n" })
        ending = separators.count == 1 ? String(separators.first ?? "\n") : "\n"
        text = ending == "\n" ? body : body.replacingOccurrences(of: ending, with: "\n")
    }

    func source(_ edited: String) -> String {
        if edited.utf8.elementsEqual(text.utf8) { return original }
        if ending == "\n" { return bom + edited }
        let normalized = edited.replacingOccurrences(of: "\r\n", with: "\n")
        return bom + normalized.replacingOccurrences(of: "\n", with: ending)
    }
}
