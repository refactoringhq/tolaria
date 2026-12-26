import Foundation
import UniformTypeIdentifiers

actor AttachmentStore {
    let root: URL

    init(root: URL) { self.root = root }

    func importFile(
        _ file: URL, protectingWith protection: VaultUploadProtection? = nil
    ) throws -> (markup: String, path: String) {
        let scoped = file.startAccessingSecurityScopedResource()
        defer { if scoped { file.stopAccessingSecurityScopedResource() } }
        let directory = try workspaceFileURL(root: root, path: "attachments")
        let mime = try? file.resourceValues(forKeys: [.contentTypeKey]).contentType?.preferredMIMEType
        let data = try Data(contentsOf: file)
        let names = try contents(directory)
        let name = AttachmentName(file.lastPathComponent, mimeType: mime,
                                  milliseconds: Int64(Date().timeIntervalSince1970 * 1000), existing: names)
        try validate(data, for: name.path, suffix: (name.path as NSString).pathExtension.lowercased())
        try protection?.remember([name.path])
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try CoordinatedWorkspaceFile(root: root).write(name.path, data: data, expectedRevision: nil)
        return (name.markup, name.path)
    }

    private func contents(_ directory: URL) throws -> [String] {
        guard FileManager.default.fileExists(atPath: directory.path) else { return [] }
        return try FileManager.default.contentsOfDirectory(atPath: directory.path)
    }

    private func validate(_ data: Data, for path: String, suffix: String) throws {
        guard suffix == "md" || AssetReference(path)?.kind == .text else { return }
        guard !data.contains(0), String(data: data, encoding: .utf8) != nil else {
            throw CocoaError(.fileReadInapplicableStringEncoding)
        }
    }
}

struct AttachmentName {
    let path: String
    let markup: String

    init(_ original: String, mimeType: String?, milliseconds: Int64, existing: [String]) {
        let filename = Self.unique(Self.safe(original), stamp: max(0, milliseconds), existing: existing)
        path = "attachments/" + filename
        let suffix = (filename as NSString).pathExtension.lowercased()
        let isImage = mimeType?.lowercased().hasPrefix("image/") == true || AssetReference(path)?.kind == .image ||
            UTType(filenameExtension: suffix)?.conforms(to: .image) == true
        let name = original.components(separatedBy: .newlines).joined(separator: " ")
        let label = MarkdownLinkLabel(raw: name).escaped
        markup = (isImage ? "!" : "") + "[\(label)](\(path))"
    }

    static func safe(_ name: String) -> String {
        let cleaned = name.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: #"[^A-Za-z0-9.\-]+"#, with: "_", options: .regularExpression)
            .drop(while: { $0 == "." })
        return cleaned.isEmpty ? "attachment" : String(cleaned)
    }

    private static func unique(_ base: String, stamp: Int64, existing: [String]) -> String {
        let occupied = Set(existing.map { $0.lowercased() })
        var candidate = "\(stamp)-\(base)"
        var index = 2
        while occupied.contains(candidate.lowercased()) {
            candidate = "\(stamp)-\(index)-\(base)"
            index += 1
        }
        return candidate
    }
}
