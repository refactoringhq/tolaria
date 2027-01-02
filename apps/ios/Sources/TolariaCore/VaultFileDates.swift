import Foundation

extension WorkspaceTextRecovery {
    /// Atomic replacement can reset creation dates. Restore the original
    /// timestamp only while the file contains the exact revision we wrote.
    func publishPreservingDates(
        _ changes: [WorkspaceTextChange], identifier: String, observer: ReplacementObserver? = nil
    ) throws {
        let dates = changes.compactMap { VaultFileDate(root: root, change: $0) }
        try writeBatch(changes, identifier: identifier, observer: observer)
        for date in dates { date.restore() }
    }
}

private struct VaultFileDate {
    let root: URL
    let change: WorkspaceTextChange
    let file: URL
    let original: Date

    init?(root: URL, change: WorkspaceTextChange) {
        guard let file = try? workspaceFileURL(root: root, path: change.path),
              let attributes = try? FileManager.default.attributesOfItem(atPath: file.path),
              let date = attributes[.creationDate] as? Date else { return nil }
        self.root = root
        self.change = change
        self.file = file
        original = date
    }

    /// The write receipt already confirms the content. Providers without
    /// mutable timestamps must still report a successful document save.
    func restore() {
        var problem: NSError?
        NSFileCoordinator().coordinate(writingItemAt: file, options: [], error: &problem) { destination in
            guard let current = try? workspaceFileURL(root: root, path: change.path),
                  current.standardizedFileURL == destination.standardizedFileURL,
                  eligible(destination),
                  (try? Data(contentsOf: destination)) == Data(change.content.utf8) else { return }
            try? FileManager.default.setAttributes([.creationDate: original], ofItemAtPath: destination.path)
        }
    }

    private func eligible(_ url: URL) -> Bool {
        guard let values = try? FileManager.default.attributesOfItem(atPath: url.path) else { return false }
        return values[.type] as? FileAttributeType == .typeRegular && values[.referenceCount] as? Int == 1
            && values[.creationDate] as? Date != original
    }
}
