import Foundation

/// Snapshot only path identities. A change to a file's text need not change
/// the scope of a folder action, but replacing one child with another does.
struct FolderContents: Equatable {
    let notes: Set<String>
    let files: Set<String>
    let folders: Set<String>
}

/// Includes archived notes, hidden assets and empty directories. Build once
/// per inventory revision so editing the name doesn't traverse a large vault.
struct FolderInventory {
    private let notes: [String]
    private let assets: [String]
    private let folders: Set<String>
    private let occupied: Set<String>

    init(notes: [String], assets: [String], folders: [String]) {
        self.notes = notes
        self.assets = assets
        self.folders = Set(folders)
        occupied = Set((notes + assets + folders).lazy.map { $0.lowercased() })
    }

    func contents(of path: String) -> FolderContents {
        let prefix = path + "/"
        return FolderContents(notes: Set(notes.lazy.filter { $0.hasPrefix(prefix) }),
                              files: Set(assets.lazy.filter { $0.hasPrefix(prefix) }),
                              folders: Set(folders.lazy.filter { $0.hasPrefix(prefix) }))
    }

    func allows(_ parent: String, moving source: String? = nil) -> Bool {
        guard parent.isEmpty || folders.contains(parent) else { return false }
        guard let source else { return true }
        let origin = source.lowercased()
        let proposed = parent.lowercased()
        return proposed != origin && !proposed.hasPrefix(origin + "/")
    }

    func destination(parent: String, name: String, moving source: String? = nil) -> String? {
        guard !name.isEmpty, VaultOperationCatalog.validFolderName(name),
              allows(parent, moving: source) else { return nil }
        if let source, !folders.contains(source) { return nil }
        let path = parent.isEmpty ? name : parent + "/" + name
        return occupied.contains(path.lowercased()) ? nil : path
    }
}
