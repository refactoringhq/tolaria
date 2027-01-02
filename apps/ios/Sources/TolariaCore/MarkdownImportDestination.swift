import Foundation

struct MarkdownImportDestination: Codable, Sendable {
    let root: WorkspaceDirectoryIdentity
    let folder: String
    let directory: WorkspaceDirectoryIdentity

    init(root vault: URL, folder: String) throws {
        root = try WorkspaceDirectoryIdentity(vault)
        self.folder = folder
        let url = try Self.location(folder, in: vault)
        directory = try WorkspaceDirectoryIdentity(url)
    }

    private static func location(_ folder: String, in root: URL) throws -> URL {
        if folder.isEmpty { return root }
        let parts = folder.split(separator: "/", omittingEmptySubsequences: false)
        guard parts.allSatisfy({ VaultOperationCatalog.validFolderName(String($0)) }) else {
            throw MarkdownImport.Failure.invalidFile
        }
        return try workspaceFileURL(root: root, path: folder)
    }

    func checkedFolder(in vault: URL) throws -> URL {
        let location = try Self.location(folder, in: vault)
        guard try WorkspaceDirectoryIdentity(vault) == root,
              try WorkspaceDirectoryIdentity(location) == directory else { throw MarkdownImport.Failure.stale }
        return location
    }

    func inventory(in vault: URL) throws -> Inventory {
        let location = try checkedFolder(in: vault)
        let contents = try FileManager.default.contentsOfDirectory(atPath: location.path)
        let occupied = Set(contents.lazy.filter(\.isMarkdownPath).map { $0.stem.lowercased() })
        return Inventory(folder: folder, occupied: occupied)
    }

    struct Inventory {
        let folder: String
        var occupied: Set<String>

        mutating func reserve(_ filename: String) throws -> String {
            guard let suffix = filename.markdownSuffix, !filename.stem.isEmpty,
                  VaultOperationCatalog.validName(filename) else { throw MarkdownImport.Failure.invalidFile }
            var name = filename
            var count = 1
            while !occupied.insert(name.stem.lowercased()).inserted {
                try Task.checkCancellation()
                count += 1
                let tail = " (\(count))" + suffix
                var base = filename.stem
                while base.utf8.count + tail.utf8.count > 255 { base.removeLast() }
                guard !base.isEmpty else { throw MarkdownImport.Failure.invalidFile }
                name = base + tail
            }
            return folder.isEmpty ? name : folder + "/" + name
        }
    }
}
