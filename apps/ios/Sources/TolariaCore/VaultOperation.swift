import Foundation

enum VaultBulkAction: Sendable {
    case organize, archive, restore, delete
}

enum VaultOperation: Sendable {
    case createFolder(path: String)
    case move(from: String, destination: String)
    case delete(path: String)
    case revise(path: String, before: String, after: String)
    case bulk(paths: [String], action: VaultBulkAction)

    static func move(from source: String, to destination: String) -> Self {
        .move(from: source, destination: destination)
    }
}

struct VaultChange: Sendable {
    let moved: [String: String]
    let deleted: Set<String>
    let changedPaths: Set<String>
    let canUndo: Bool
    let canRedo: Bool
}

/// One durable edit history per managed vault. No editor or navigation state is retained here.
actor VaultOperations {
    private let root: URL
    private let home: URL
    private let alias: String?
    private let afterStep: @Sendable (Int) throws -> Void

    init(root: URL, home: URL, alias: String? = nil, afterStep: @escaping @Sendable (Int) throws -> Void = { _ in }) {
        self.root = root
        self.home = home
        self.alias = alias
        self.afterStep = afterStep
    }

    @discardableResult
    func perform(_ action: VaultOperation, expecting snapshot: VaultSnapshot) throws -> VaultChange {
        try coordinate { history in
            let catalog = try VaultOperationCatalog(snapshot, root: history.store.root, alias: alias)
            return try history.submit(action, catalog: catalog)
        }
    }

    @discardableResult
    func undo() throws -> VaultChange {
        try coordinate { try $0.repeatAction(undo: true) }
    }

    @discardableResult
    func redo() throws -> VaultChange {
        try coordinate { try $0.repeatAction(undo: false) }
    }

    @discardableResult
    func recover() throws -> VaultChange {
        try coordinate { $0.recovered }
    }

    private func coordinate(_ action: (VaultOperationHistory) throws -> VaultChange) throws -> VaultChange {
        workspaceMutationLock.lock()
        defer { workspaceMutationLock.unlock() }
        let store = try managedWorkspaceText(root.absoluteString, home: home)
        try requireWorkspaceMutationRoot(store.root)
        try store.recover()
        let key = textRecoveryDigest(Data(try managedWorkspaceRelativePath(root.absoluteString, home: home).utf8))
        let directory = try workspaceFileURL(root: home, path: "Library/Application Support/TolariaOperations/\(key)")
        let history = try VaultOperationHistory(store: store, directory: directory, afterStep: afterStep)
        return try action(history)
    }
}
