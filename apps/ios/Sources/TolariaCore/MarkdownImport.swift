import Foundation

/// A review owns immutable inputs. Only the chosen copies enter the journal.
/// File provider URLs, unselected previews and selection state stay in memory.
struct MarkdownImport: Identifiable, Sendable {
    enum Failure: Error {
        case invalidFile, tooLarge, sourceChanged, stale
    }

    struct Item: Identifiable, Sendable {
        let id: Int
        let filename: String
        let path: String
        let preview: String
        fileprivate let source: URL
        fileprivate let bytes: Data
    }

    let id: UUID
    let vault: Vault
    let folder: String
    let items: [Item]
    fileprivate let destination: MarkdownImportDestination

    static func review(urls: [URL], in vault: Vault, folder: String = "") async throws -> Self {
        try await Reviewer().prepare(urls, in: vault, folder: folder)
    }

    func refreshed(in vault: Vault) async throws -> Self {
        guard vault == self.vault else { throw Failure.stale }
        return try await Reviewer().update(self)
    }

    func matches(note: Note) -> Bool {
        guard let item = items.first(where: { $0.path.utf8.elementsEqual(note.path.utf8) }) else { return false }
        return item.bytes.elementsEqual(note.source.utf8)
    }

    func selection(_ ids: Set<Int>) throws -> Selection {
        let copies = items.filter { ids.contains($0.id) }
        guard !copies.isEmpty, copies.count == ids.count else { throw Failure.invalidFile }
        for item in copies {
            let bytes = try MarkdownImportReader.read(item.source, remaining: Int.max)
            guard bytes == item.bytes else { throw Failure.sourceChanged }
        }
        return Selection(id: id, destination: destination, protect: vault.repositoryURL != nil,
                         files: copies.map { Copy(path: $0.path, data: $0.bytes) })
    }

    struct Copy {
        let path: String
        let data: Data
    }

    struct Selection {
        let id: UUID
        let destination: MarkdownImportDestination
        let protect: Bool
        let files: [Copy]
    }

    private actor Reviewer {
        func prepare(_ urls: [URL], in vault: Vault, folder: String) throws -> MarkdownImport {
            guard urls.count <= 100 else { throw Failure.tooLarge }
            guard !urls.isEmpty, Set(urls).count == urls.count else { throw Failure.invalidFile }
            let target = try MarkdownImportDestination(root: vault.root, folder: folder)
            var names = try target.inventory(in: vault.root)
            var remaining = 8 * 1_024 * 1_024
            var items: [Item] = []
            for (index, file) in urls.enumerated() {
                let bytes = try MarkdownImportReader.read(file, remaining: remaining)
                let preview = try preview(bytes)
                remaining -= bytes.count
                let name = file.lastPathComponent
                let path = try names.reserve(name)
                items.append(Item(id: index, filename: name, path: path, preview: preview, source: file, bytes: bytes))
            }
            return MarkdownImport(id: UUID(), vault: vault, folder: folder, items: items, destination: target)
        }

        func update(_ review: MarkdownImport) throws -> MarkdownImport {
            var names = try review.destination.inventory(in: review.vault.root)
            let items = try review.items.map { item in
                try Item(id: item.id, filename: item.filename, path: names.reserve(item.filename),
                         preview: item.preview, source: item.source, bytes: item.bytes)
            }
            return MarkdownImport(id: review.id, vault: review.vault, folder: review.folder,
                                  items: items, destination: review.destination)
        }

        private func preview(_ bytes: Data) throws -> String {
            guard !bytes.contains(0), let text = workspaceUTF8(bytes) else { throw Failure.invalidFile }
            let document = MarkdownDocument(text)
            guard !document.unclosed else { return "" }
            let preview = NotePreview(String(document.body.prefix(1_024)))
            return preview.snippet.isEmpty ? String((preview.heading ?? "").prefix(160)) : preview.snippet
        }
    }
}
