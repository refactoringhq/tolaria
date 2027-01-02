import Foundation

extension SyncRecord {
    /// A folder move can be recorded as a single path. Split only the
    /// affected folder receipts, retaining newer, more specific edits.
    mutating func acknowledgePartial(_ paths: Set<String>, remaining: Set<String>, through checkpoint: Int) {
        let selected = Set(paths.flatMap(Self.receiptKeys))
        var split: [Data: Int] = [:]
        pendingPaths.removeAll { entry in
            let key = Data(entry.path.utf8)
            guard entry.revision <= checkpoint, selected.contains(key) else { return false }
            split[key] = max(split[key] ?? 0, entry.revision)
            return true
        }
        let retained = Set(pendingPaths.map { Data($0.path.utf8) })
        for path in remaining.sorted() where !retained.contains(Data(path.utf8)) {
            guard let revision = Self.receiptKeys(path).compactMap({ split[$0] }).max() else { continue }
            let entry = PendingPath(path: path, revision: revision)
            if entry.valid { pendingPaths.append(entry) }
        }
    }

    private static func receiptKeys(_ path: String) -> [Data] {
        var result: [Data] = [Data(path.utf8)]
        for index in path.utf8.indices where path.utf8[index] == 47 {
            result.append(Data(path.utf8[..<index]))
        }
        return result
    }
}
