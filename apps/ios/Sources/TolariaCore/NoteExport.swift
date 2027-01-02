import CoreGraphics
import Foundation

struct NoteExport: Identifiable, Sendable {
    enum Format: Sendable { case pdf, markdown }

    let id = UUID()
    let path: String
    let format: Format
    let filename: String
    let title: String
    let bytes: Data
    let body: String
    private let unclosed: Bool
    private let sheet: Bool

    /// An unopened row is only an index snapshot. Reject a replaced, removed or unindexed file.
    static func checkedMarkdown(_ note: Note, on disk: VaultDisk) async throws -> Self {
        let current = try await ListNoteReadback(note).readback(on: disk)
        try Task.checkCancellation()
        return Self(path: current.path, source: current.source, format: .markdown)
    }

    init(path: String, source: String, format: Format) {
        let snapshot = Note(path: path, source: source, modified: .distantPast)
        self.path = path
        self.format = format
        filename = Self.stem(path) + (format == .pdf ? ".pdf" : ".md")
        title = snapshot.title
        bytes = Data(source.utf8)
        body = snapshot.body
        unclosed = MarkdownDocument(source).unclosed
        sheet = snapshot.displaysAsSheet
    }

    func render(
        paper: NativePDF.Paper = .isoA4,
        assets: [String] = [],
        image: (AssetReference) -> CGImage? = { _ in nil }
    ) throws -> Data {
        if format == .markdown { return bytes }
        guard !unclosed else { throw CocoaError(.fileReadCorruptFile) }
        let renderer = try NativePDF(title: title, paper: paper)
        var parser = ExportLineParser(literal: sheet)
        for raw in body.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline) {
            try Task.checkCancellation()
            guard let line = parser.next(String(raw)) else { continue }
            if let picture = localImage(line, assets: assets, image: image) {
                renderer.picture(picture)
            } else {
                try renderer.draw(line)
            }
        }
        return renderer.finish()
    }

    private func localImage(
        _ line: ExportLine,
        assets: [String],
        image: (AssetReference) -> CGImage?
    ) -> CGImage? {
        guard let link = line.destination,
              let asset = AssetReference.resolve(link, from: path, assets: assets),
              asset.kind == .image else { return nil }
        return image(asset)
    }

    private static func stem(_ path: String) -> String {
        let name = (path as NSString).lastPathComponent
        let ext = (name as NSString).pathExtension.lowercased()
        let raw = ["markdown", "md"].contains(ext) ? (name as NSString).deletingPathExtension : name
        let invalid = CharacterSet(charactersIn: "<>:\"/\\|?*").union(.controlCharacters).union(.whitespacesAndNewlines)
        let clean = raw.components(separatedBy: invalid).filter { !$0.isEmpty }.joined(separator: " ")
        var result = ""
        for character in clean.drop(while: { $0 == "." }).prefix(96) {
            guard result.utf8.count + character.utf8.count < 246 else { break }
            result.append(character)
        }
        return result.isEmpty ? "note" : result
    }
}

struct ExportLine {
    enum Style: Equatable {
        case heading(Int), text, item, quote, rule, code, caption
    }

    let text: String
    let style: Style
    var destination: String?

    var size: CGFloat {
        switch style {
        case .heading(let level): max(14, 28 - 4 * CGFloat(level))
        case .code, .caption: 10.5
        default: 12
        }
    }

    var indent: CGFloat {
        switch style {
        case .item, .quote: 14
        case .code: 8
        default: 0
        }
    }
}

private struct ExportLineParser {
    let literal: Bool
    private var fence: String?
    private static let image = try? NSRegularExpression(
        pattern: #"^\s*!\[([^\]]*)\]\((<[^>]+>|\S+?)(?:\s+["'][^"']*["'])?\)\s*$"#
    )

    init(literal: Bool) { self.literal = literal }

    mutating func next(_ line: String) -> ExportLine? {
        if literal { return ExportLine(text: line, style: .code) }
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        if let fence {
            if trimmed.hasPrefix(fence), trimmed.allSatisfy({ $0 == fence.first }) {
                self.fence = nil
                return nil
            }
            return ExportLine(text: line, style: .code)
        }
        if trimmed.hasPrefix("~~~") || trimmed.hasPrefix("\u{60}\u{60}\u{60}") {
            fence = String(trimmed.prefix { $0 == trimmed.first })
            return nil
        }
        if let image = Self.picture(line) { return image }
        guard let first = MarkdownSyntax.tokens(in: line).first else { return ExportLine(text: line, style: .text) }
        return Self.styled(line, token: first)
    }

    private static func picture(_ line: String) -> ExportLine? {
        let text = line as NSString
        let range = NSRange(location: 0, length: text.length)
        guard let match = image?.firstMatch(in: line, range: range) else { return nil }
        let label = text.substring(with: match.range(at: 1))
        let target = text.substring(with: match.range(at: 2))
        return ExportLine(text: label.isEmpty ? "▧" : label, style: .caption, destination: target)
    }

    private static func styled(_ line: String, token: MarkdownToken) -> ExportLine {
        let source = line as NSString
        let rest = source.substring(from: NSMaxRange(token.range)).trimmingCharacters(in: .whitespaces)
        switch token.kind {
        case .heading(let level): return ExportLine(text: source.substring(with: token.content), style: .heading(level))
        case .rule: return ExportLine(text: "", style: .rule)
        case .quote: return ExportLine(text: rest, style: .quote)
        case .task(let done): return ExportLine(text: (done ? "☑  " : "☐  ") + rest, style: .item)
        case .marker:
            let marker = source.substring(with: token.range)
            let prefix = marker.first?.isNumber == true ? marker : "•"
            return ExportLine(text: prefix + "  " + rest, style: .item)
        default: return ExportLine(text: line, style: .text)
        }
    }
}
