import CLibgit2
import Foundation

/// Conflicts stay in a temporary in-memory index until all decisions match both tips.
struct GitConflict {
    let index: OpaquePointer
    let root: URL

    func review(_ history: GitHistory, resolution: GitResolution?) throws -> GitReview? {
        let paths = try conflictPaths()
        let current = history.review(paths: paths)
        guard let resolution else { return paths.isEmpty ? nil : current }
        guard !paths.isEmpty, resolution.review == current, resolution.choices.keys.sorted() == paths else {
            throw GitFailure.staleReview
        }
        for path in paths {
            guard let choice = resolution.choices[path] else { throw GitFailure.staleReview }
            try apply(choice, to: path)
        }
        return nil
    }

    private func conflictPaths() throws -> [String] {
        var iterator: OpaquePointer?
        try checkGit(git_index_conflict_iterator_new(&iterator, index))
        defer { git_index_conflict_iterator_free(iterator) }
        var result: [String] = []
        while let path = try next(iterator) { result.append(path) }
        return result.sorted()
    }

    private func next(_ iterator: OpaquePointer?) throws -> String? {
        var base: UnsafePointer<git_index_entry>?
        var local: UnsafePointer<git_index_entry>?
        var remote: UnsafePointer<git_index_entry>?
        let status = git_index_conflict_next(&base, &local, &remote, iterator)
        if status == GIT_ITEROVER.rawValue { return nil }
        try checkGit(status)
        let names = [base, local, remote].compactMap { $0.map { String(cString: $0.pointee.path) } }
        guard let first = names.first, Set(names).count == 1 else { throw GitFailure.unsupportedConflict }
        return first
    }

    private func apply(_ choice: GitChoice, to path: String) throws {
        let local = git_index_get_bypath(index, path, 2)?.pointee
        let incoming = git_index_get_bypath(index, path, 3)?.pointee
        switch choice {
        case .local:
            try stage(local, at: path)
        case .remote:
            try stage(incoming, at: path)
        case .both:
            try stage(local ?? incoming, at: path)
            if local != nil, let incoming { try stage(incoming, at: alternatePath(for: path)) }
        }
        try checkGit(git_index_conflict_remove(index, path))
    }

    private func stage(_ entry: git_index_entry?, at path: String) throws {
        guard var entry else { return }
        entry.flags &= ~UInt16(GIT_INDEX_ENTRY_STAGEMASK | GIT_INDEX_ENTRY_NAMEMASK)
        try path.withCString { name in
            entry.path = name
            try checkGit(git_index_add(index, &entry))
        }
    }

    private func alternatePath(for path: String) throws -> String {
        let stem = (path as NSString).deletingPathExtension
        let ext = (path as NSString).pathExtension
        let suffix = ext.isEmpty ? "" : ".\(ext)"
        for indexNumber in 1...10_000 {
            let number = indexNumber == 1 ? "" : " \(indexNumber)"
            let candidate = "\(stem) (remote\(number))\(suffix)"
            if available(candidate) { return candidate }
        }
        throw GitFailure.unsupportedConflict
    }

    private func available(_ path: String) -> Bool {
        guard !FileManager.default.fileExists(atPath: root.appending(path: path).path) else { return false }
        let candidate = path.lowercased()
        let count = git_index_entrycount(index)
        for position in 0..<count {
            guard let entry = git_index_get_byindex(index, position),
                  let raw = entry.pointee.path else { continue }
            if Self.collides(String(cString: raw).lowercased(), with: candidate) { return false }
        }
        return true
    }

    private static func collides(_ existing: String, with candidate: String) -> Bool {
        if existing == candidate { return true }
        if existing.hasPrefix(candidate + "/") { return true }
        return candidate.hasPrefix(existing + "/")
    }
}
