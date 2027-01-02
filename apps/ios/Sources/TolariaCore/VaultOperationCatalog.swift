import Foundation
#if canImport(UniformTypeIdentifiers)
import UniformTypeIdentifiers
#endif

struct VaultOperationCatalog {
    let root: URL
    let alias: String?
    let files: [String: VaultFile]
    let folders: Set<String>
    let paths: Set<String>
    private let occupied: Set<String>

    init(_ snapshot: VaultSnapshot, root: URL, alias: String?) throws {
        self.root = root
        self.alias = alias
        files = Dictionary(snapshot.files.map { ($0.path, $0) }, uniquingKeysWith: { first, _ in first })
        folders = Set(snapshot.folders)
        paths = Set(files.keys).union(folders)
        occupied = Set(paths.map { $0.lowercased() })
        guard files.count == snapshot.files.count else { throw WorkspaceFileError.invalidPath }
        try verifyInventory()
    }

    private func verifyInventory() throws {
        let index = try WorkspaceFileIndex(root: root).read()
        let legacy = try SavedView.legacyFiles(in: root)
        try verifyLegacyViews(legacy)
        guard let names = index["directories"] as? [String], Set(names) == folders,
              let rows = index["files"] as? [[String: Any]], rows.count + legacy.count == files.count else {
            throw WorkspaceFileError.externalChange
        }
        for row in rows {
            guard let path = row["relativePath"] as? String, let file = files[path],
                  let content = row["content"] as? String, matches(file, content, row) else {
                throw WorkspaceFileError.externalChange
            }
        }
    }

    private func verifyLegacyViews(_ views: [VaultFile]) throws {
        for view in views {
            guard let prior = files[view.path], let text = view.source,
                  prior.source?.utf8.elementsEqual(text.utf8) == true else {
                throw WorkspaceFileError.externalChange
            }
        }
    }

    private func matches(_ file: VaultFile, _ content: String, _ row: [String: Any]) -> Bool {
        if let source = file.source { return source.utf8.elementsEqual(content.utf8) }
        let milliseconds = row["modifiedAt"] as? Double ?? row["createdAt"] as? Double ?? 0
        let date = Date(timeIntervalSince1970: milliseconds / 1_000)
        return date == file.modified
    }

    func existing(_ path: String) throws -> URL {
        guard paths.contains(path) else { throw WorkspaceFileError.externalChange }
        return try workspaceFileURL(root: root, path: path)
    }

    func destination(_ path: String, folder: Bool = false) throws -> URL {
        let url = try workspaceFileURL(root: root, path: path)
        let parent = (path as NSString).deletingLastPathComponent
        let name = url.lastPathComponent
        let valid = folder ? Self.validFolderName(name) : Self.validName(name)
        guard parent.isEmpty || folders.contains(parent), valid else {
            throw WorkspaceFileError.invalidPath
        }
        guard !occupied.contains(path.lowercased()),
              !FileManager.default.fileExists(atPath: url.path) else { throw CocoaError(.fileWriteFileExists) }
        return url
    }

    func checkedSubtree(_ path: String) throws -> Set<String> {
        guard folders.contains(path) else { return [path] }
        let prefix = path + "/"
        let children = paths.filter { $0.hasPrefix(prefix) }
        var inventory = VaultFolderGuard(folders: folders, remaining: children)
        try inventory.verify(path, in: root)
        return children.union([path])
    }

    func note(_ path: String) -> Note? {
        guard path.isMarkdownPath, let file = files[path], let source = file.source else { return nil }
        return Note(path: path, source: source, modified: file.modified, created: file.created)
    }

    static func validFolderName(_ name: String) -> Bool {
        // WorkspaceFileIndex skips node_modules and package descendants.
        guard !name.isEmpty, validName(name), name.lowercased() != "node_modules" else { return false }
        #if canImport(UniformTypeIdentifiers)
        let suffix = (name as NSString).pathExtension
        // The same extension can describe a file or a directory (for example .app).
        if !suffix.isEmpty, let type = UTType(filenameExtension: suffix, conformingTo: .directory),
           type.conforms(to: .package) { return false }
        #endif
        return true
    }

    static func validName(_ name: String) -> Bool {
        let invalid = CharacterSet.controlCharacters.union(CharacterSet(charactersIn: "<>:\"/\\|?*"))
        guard !name.hasPrefix("."), !name.hasSuffix("."), name == name.trimmingCharacters(in: .whitespaces),
              name.rangeOfCharacter(from: invalid) == nil, name.utf8.count <= 255 else { return false }
        let device = name.prefix { $0 != "." }.uppercased()
        let reserved = ["CON", "NUL", "AUX", "PRN"] + (1...9).flatMap { ["COM\($0)", "LPT\($0)"] }
        return !reserved.contains(device)
    }
}
