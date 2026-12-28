import Foundation

struct ViewEdit: Sendable {
    fileprivate struct Change: Sendable {
        let path: String
        let before: String?
        let after: String?

        var reversed: Change { Change(path: path, before: after, after: before) }
    }

    fileprivate let changes: [Change]
    // Unchanged definitions matter to a relative move, but never belong in the journal.
    private var neighbors: [String: Data]?

    var paths: [String] { changes.map(\.path) }
    var reversed: ViewEdit {
        ViewEdit(changes: changes.reversed().map(\.reversed), neighbors: neighbors)
    }

    static func save(_ draft: ViewDraft, replacing view: SavedView?, in views: [SavedView]) throws -> ViewEdit {
        guard view?.editable != false else { throw WorkspaceFileError.invalidPath }
        let views = views.filter(\.editable)
        let path = view?.path ?? filename(draft.name, in: views)
        let highest = views.map(\.order).filter { $0 != .max }.max()
        let order = view?.order ?? highest.map { $0 + 1 } ?? views.count
        let source = try draft.source(replacing: view, order: order)
        let parsed = try SavedView(path: path, source: source)
        guard parsed.order == order else { throw NotePropertyError.unsafeReplacement }
        return ViewEdit(changes: [Change(path: path, before: view?.source, after: source)])
    }

    static func delete(_ view: SavedView) -> ViewEdit {
        if SavedView.isBase(view.path) { return ViewEdit(changes: []) }
        return ViewEdit(changes: [Change(path: view.path, before: view.source, after: nil)])
    }

    static func move(_ view: SavedView, offset: Int, in views: [SavedView]) throws -> ViewEdit {
        let views = views.filter(\.editable)
        guard [-1, 1].contains(offset), let index = views.firstIndex(where: { $0.path == view.path }),
              views.indices.contains(index + offset) else { throw CocoaError(.fileNoSuchFile) }
        guard views[index].source.utf8.elementsEqual(view.source.utf8) else {
            throw WorkspaceFileError.externalChange
        }
        var sorted = views
        sorted.swapAt(index, index + offset)
        let changes: [Change] = try sorted.enumerated().compactMap { order, entry in
            guard entry.order != order else { return nil }
            let updated = try ViewMap(entry.source).replacing(["order": String(order)], in: entry.source)
            return Change(path: entry.path, before: entry.source, after: updated)
        }
        let changed = Set(changes.map(\.path))
        let others = views.filter { !changed.contains($0.path) }
        let originals = others.map { ($0.path, Data($0.source.utf8)) }
        let neighbors = Dictionary(originals, uniquingKeysWith: { first, _ in first })
        return ViewEdit(changes: changes, neighbors: neighbors)
    }

    private func checkOrder(_ current: [String: SavedView]) throws {
        guard let neighbors else { return }
        let current = current.filter { $0.value.editable }
        guard current.count == changes.count + neighbors.count else { throw WorkspaceFileError.externalChange }
        for (path, expected) in neighbors {
            guard current[path]?.source.utf8.elementsEqual(expected) == true else {
                throw WorkspaceFileError.externalChange
            }
        }
    }

    func applying(to views: [SavedView]) throws -> [SavedView] {
        var result = Dictionary(views.map { ($0.path, $0) }, uniquingKeysWith: { first, _ in first })
        try checkOrder(result)
        for change in changes {
            let current = result[change.path]?.source
            guard current.map({ Data($0.utf8) }) == change.before.map({ Data($0.utf8) }) else {
                throw WorkspaceFileError.externalChange
            }
            result[change.path] = try change.after.map { try SavedView(path: change.path, source: $0) }
        }
        return result.values.sorted(by: SavedView.precedes)
    }

    fileprivate func validate(in catalog: VaultOperationCatalog) throws {
        guard Set(paths).count == paths.count, paths.allSatisfy(SavedView.supports) else {
            throw WorkspaceFileError.invalidPath
        }
        _ = try applying(to: SavedView.read(from: Array(catalog.files.values)))
    }

    private static func filename(_ name: String, in views: [SavedView]) -> String {
        let normalized = name.precomposedStringWithCompatibilityMapping.lowercased()
        let slug = normalized.split { !$0.isLetter && !$0.isNumber }.joined(separator: "-")
        let stem = reserved(slug) ? slug + "-view" : (slug.isEmpty ? "view" : slug)
        let used = Set(views.map { ($0.path as NSString).lastPathComponent.lowercased() })
        var filename = stem + ".yml"
        var suffix = 2
        while used.contains(filename) {
            filename = "\(stem)-\(suffix).yml"
            suffix += 1
        }
        return "views/" + filename
    }

    private static func reserved(_ slug: String) -> Bool {
        slug.range(of: #"^(con|prn|aux|nul|com[1-9]|lpt[1-9])$"#, options: .regularExpression) != nil
    }
}

extension VaultOperationPlan {
    mutating func applyViews(_ edit: ViewEdit, catalog: VaultOperationCatalog, record: URL) throws {
        try edit.validate(in: catalog)
        for change in edit.changes {
            let path = change.path
            switch (change.before, change.after) {
            case let (before?, after?):
                try reviseView(path, before: before, after: after)
            case let (before?, nil):
                try deleteView(path, before: before, catalog: catalog)
            case let (nil, after?):
                try createView(path, source: after, catalog: catalog, record: record)
            case (nil, nil):
                throw WorkspaceFileError.invalidPath
            }
        }
    }

    private mutating func reviseView(_ path: String, before: String, after: String) throws {
        // A legacy edit must remain visible to the bounded legacy index.
        if path.hasPrefix(".laputa/"), after.utf8.count > 1_048_576 { throw WorkspaceFileError.invalidPath }
        guard !before.utf8.elementsEqual(after.utf8) else { return }
        let revision = VaultRevisionRequest(path: path, before: before, after: after)
        edits.append(VaultRevision(literal: revision))
    }

    private mutating func deleteView(_ path: String, before: String, catalog: VaultOperationCatalog) throws {
        let file = try catalog.existing(path)
        let transfer = try VaultTransfer(from: .file(path), to: .archive(UUID()), observing: file)
        guard !transfer.before.directory, transfer.before.digest == textRecoveryDigest(Data(before.utf8)) else {
            throw WorkspaceFileError.externalChange
        }
        transfers.append(transfer)
        deleted.insert(path)
    }

    private mutating func createView(
        _ path: String, source: String, catalog: VaultOperationCatalog, record: URL
    ) throws {
        let name = (path as NSString).lastPathComponent
        guard path.hasPrefix("views/"), VaultOperationCatalog.validName(name) else {
            throw WorkspaceFileError.invalidPath
        }
        // Stage the first view and its directory together. Undo can only take the
        // directory back while its full fingerprint matches the original.
        let needsFolder = !catalog.folders.contains("views")
        let destination = needsFolder ? "views" : path
        _ = try catalog.destination(destination)
        let id = UUID()
        let staged = try workspaceFileURL(root: record, path: id.uuidString)
        if needsFolder {
            try FileManager.default.createDirectory(at: staged, withIntermediateDirectories: false)
            created.insert("views")
        }
        let file = needsFolder ? try workspaceFileURL(root: staged, path: name) : staged
        try Data(source.utf8).write(to: file, options: .withoutOverwriting)
        transfers.append(try VaultTransfer(from: .archive(id), to: .file(destination), observing: staged))
        created.insert(path)
    }
}

struct SavedViewSelection {
    private var removed: SavedView?

    mutating func refresh(
        _ current: SavedView?, scope: CollectionScope, views: [SavedView], change: VaultChange?
    ) -> SavedView? {
        if let current {
            let match = views.first { $0.path == current.path }
            removed = match == nil && change?.deleted.contains(current.path) == true ? current : nil
            return match
        }
        guard scope == .all else {
            removed = nil
            return nil
        }
        guard let removed, let change, change.changedPaths.contains(removed.path),
              !change.deleted.contains(removed.path) else { return nil }
        self.removed = nil
        // A fresh creation can reuse even identical bytes. Undo and Redo
        // replay a prior record without completing a new submission.
        guard change.completedSubmission == nil else { return nil }
        return views.first { $0.path == removed.path && $0.source.utf8.elementsEqual(removed.source.utf8) }
    }
}

extension SavedView {
    // WorkspaceFileIndex intentionally excludes hidden directories. Read only the legacy view folder.
    static func legacyFiles(in root: URL) throws -> [VaultFile] {
        let directory = try workspaceFileURL(root: root, path: ".laputa/views")
        let manager = FileManager.default
        guard manager.fileExists(atPath: directory.path) else { return [] }
        let filenames = try manager.contentsOfDirectory(atPath: directory.path)
        return try filenames.compactMap { name in
            let path = ".laputa/views/" + name
            guard !name.hasPrefix("."), supports(path) else { return nil }
            let file = try workspaceFileURL(root: root, path: path)
            let keys: Set<URLResourceKey> = [.isRegularFileKey, .contentModificationDateKey, .fileSizeKey]
            let values = try file.resourceValues(forKeys: keys)
            guard values.isRegularFile == true, (values.fileSize ?? 0) <= 1_048_576 else { return nil }
            let snapshot = try CoordinatedWorkspaceFile(root: root).read(path)
            let text = String(data: snapshot.data, encoding: .utf8)
            return VaultFile(path: path, source: text, modified: values.contentModificationDate ?? .distantPast)
        }
    }
}
