import Foundation

struct TrashDestination: Sendable, Identifiable {
    enum Reason: Sendable { case original, conflict, missingFolder }

    let item: TrashItem
    let path: String
    let reason: Reason
    var id: UUID { item.id }

    init(_ item: TrashItem, root: URL) throws {
        self.item = item
        let file = try workspaceFileURL(root: root, path: item.path)
        let parent = file.deletingLastPathComponent()
        let exists = FileManager.default.fileExists(atPath: parent.path)
        let folder = exists ? parent : root
        try requireWorkspaceMutationRoot(folder)
        let names = try FileManager.default.contentsOfDirectory(atPath: folder.path)
        let stems = Set(names.map { $0.stem.lowercased() })
        let original = file.lastPathComponent
        let prefix = exists ? (item.path as NSString).deletingLastPathComponent : ""
        let chosen = try Self.available(original, stems: stems)
        path = prefix.isEmpty ? chosen : prefix + "/" + chosen
        reason = exists ? (chosen == original ? .original : .conflict) : .missingFolder
    }

    private static func available(_ name: String, stems: Set<String>) throws -> String {
        guard let suffix = name.markdownSuffix else { throw WorkspaceFileError.invalidPath }
        if VaultOperationCatalog.validName(name), !stems.contains(name.stem.lowercased()) { return name }
        let base = CreationPaths.slug(String(name.stem.unicodeScalars.prefix(42))) + "-recovered"
        for index in 1...(stems.count + 1) {
            let stem = index == 1 ? base : base + "-" + String(index)
            if !stems.contains(stem.lowercased()), VaultOperationCatalog.validName(stem + suffix) {
                return stem + suffix
            }
        }
        throw NoteCreationError.duplicatePath
    }

    /// Relocation might move a private file outside its old ignore rule.
    func protect(_ item: TrashItem, directory: URL) throws {
        guard reason != .original else { return }
        try VaultUploadProtection(directory: directory).remember([path])
    }
}
