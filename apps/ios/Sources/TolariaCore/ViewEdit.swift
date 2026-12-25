import Foundation

struct ViewEdit {
    fileprivate struct Change {
        let path: String
        let before: String?
        let after: String?

        var reversed: Change { Change(path: path, before: after, after: before) }
    }

    fileprivate let changes: [Change]

    var paths: [String] { changes.map(\.path) }
    var reversed: ViewEdit { ViewEdit(changes: changes.reversed().map(\.reversed)) }

    static func save(_ draft: ViewDraft, replacing view: SavedView?, in views: [SavedView]) throws -> ViewEdit {
        let path = view?.path ?? filename(draft.name, in: views)
        let highest = views.map(\.order).filter { $0 != .max }.max()
        let order = view?.order ?? highest.map { $0 + 1 } ?? views.count
        let source = try draft.source(replacing: view, order: order)
        let parsed = try SavedView(path: path, source: source)
        guard parsed.order == order else { throw NotePropertyError.unsafeReplacement }
        return ViewEdit(changes: [Change(path: path, before: view?.source, after: source)])
    }

    static func delete(_ view: SavedView) -> ViewEdit {
        ViewEdit(changes: [Change(path: view.path, before: view.source, after: nil)])
    }

    static func move(_ view: SavedView, offset: Int, in views: [SavedView]) throws -> ViewEdit {
        guard [-1, 1].contains(offset), let index = views.firstIndex(where: { $0.path == view.path }),
              views.indices.contains(index + offset) else { throw CocoaError(.fileNoSuchFile) }
        var sorted = views
        sorted.swapAt(index, index + offset)
        let changes: [Change] = try sorted.enumerated().compactMap { order, entry in
            guard entry.order != order else { return nil }
            let updated = try ViewMap(entry.source).replacing(["order": String(order)], in: entry.source)
            return Change(path: entry.path, before: entry.source, after: updated)
        }
        return ViewEdit(changes: changes)
    }

    func applying(to views: [SavedView]) throws -> [SavedView] {
        var result = Dictionary(views.map { ($0.path, $0) }, uniquingKeysWith: { first, _ in first })
        for change in changes {
            let current = result[change.path]?.source
            guard current.map({ Data($0.utf8) }) == change.before.map({ Data($0.utf8) }) else {
                throw WorkspaceFileError.externalChange
            }
            result[change.path] = try change.after.map { try SavedView(path: change.path, source: $0) }
        }
        return result.values.sorted(by: SavedView.precedes)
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

extension VaultDisk {
    // Each change uses the same compare-and-swap and recovery journal as note writes.
    // If a later write fails, compensate applied entries without clobbering fresher edits.
    func apply(_ edit: ViewEdit) throws {
        var undo = [ViewEdit.Change]()
        do {
            for change in edit.changes {
                try applyChange(change)
                undo.append(change.reversed)
            }
        } catch {
            for change in undo.reversed() { try? applyChange(change) }
            throw error
        }
    }

    private func applyChange(_ change: ViewEdit.Change) throws {
        guard SavedView.supports(change.path) else { throw WorkspaceFileError.invalidPath }
        if let source = change.after {
            try write(change.path, source: source, expecting: change.before)
        } else if let original = change.before {
            try delete(change.path, expecting: original)
        }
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
