import CLibgit2
import Foundation

struct GitCommitBase: Equatable, Sendable {
    let root: URL
    let device: UInt64
    let directory: UInt64
    let head: String?
    let branch: Data
    let index: Data?

    init(_ repo: GitRepository) throws {
        root = repo.root
        let metadata = root.appending(path: ".git")
        let values = try FileManager.default.attributesOfItem(atPath: metadata.path)
        guard let device = values[.systemNumber] as? NSNumber,
              let directory = values[.systemFileNumber] as? NSNumber else {
            throw GitFailure.unsafeRepository
        }
        self.device = device.uint64Value
        self.directory = directory.uint64Value
        branch = Data(try repo.currentBranch().utf8)
        head = try repo.selectedParent()
        let file = metadata.appending(path: "index")
        let kind = try GitPaths.itemKind(file)
        guard kind == .typeRegular || (kind == nil && head == nil) else { throw GitFailure.unsafeRepository }
        index = kind == nil ? nil : try Data(contentsOf: file)
    }

    func verify(_ repo: GitRepository) throws {
        guard try Self(repo) == self else { throw GitFailure.staleReview }
    }
}

extension GitRepository {
    func selectedParent() throws -> String? {
        let unborn = git_repository_head_unborn(raw)
        if unborn == 1 { return nil }
        try checkGit(unborn)
        return gitID(try reference("HEAD"))
    }

    func selectedBase(_ head: String?) throws -> GitTree {
        try head.map { try GitTree(commit: pulseID($0), repo: raw) } ?? GitTree()
    }

    func commitReview() throws -> GitCommitReview {
        let base = try GitCommitBase(self)
        let parent = try selectedBase(base.head)
        var index: OpaquePointer?
        try checkGit(git_repository_index(&index, raw))
        defer { git_index_free(index) }
        guard let index else { throw GitFailure.unsafeRepository }
        try requireUnstaged(index, parent: parent)
        let files = try changedFiles(parent)
        try base.verify(self)
        guard let branch = String(data: base.branch, encoding: .utf8) else { throw GitFailure.unsafeRepository }
        return GitCommitReview(branch: branch, files: files, base: base)
    }

    func requireUnstaged(_ index: OpaquePointer, parent: GitTree) throws {
        guard git_index_has_conflicts(index) == 0 else { throw GitFailure.dirty }
        let tree = try GitTree(index: index)
        guard tree.files.count == parent.files.count else { throw GitFailure.dirty }
        try requireVisibleEntries(index)
        try parent.requireSameFiles(as: tree)
    }

    private func changedFiles(_ parent: GitTree) throws -> [GitCommitReview.File] {
        var options = git_status_options()
        try checkGit(git_status_options_init(&options, UInt32(GIT_STATUS_OPTIONS_VERSION)))
        options.update_index = GIT_INDEX_UPDATE_NONE
        options.flags = GIT_STATUS_INCLUDE_UNTRACKED.rawValue | GIT_STATUS_RECURSE_UNTRACKED_DIRS.rawValue
        var status: OpaquePointer?
        try checkGit(git_status_workdir(&status, raw, &options))
        defer { git_status_free(status) }
        var files: [GitCommitReview.File] = []
        var seen = Set<String>()
        for offset in 0..<git_status_entrycount(status) {
            try Task.checkCancellation()
            guard let entry = git_status_byindex(status, offset)?.pointee, entry.head_to_index == nil else {
                throw GitFailure.dirty
            }
            guard try GitFileModes.hasWorktreeChange(entry, repo: self) else { continue }
            let path = try changedPath(entry)
            guard seen.insert(path.lowercased()).inserted else { throw GitFailure.unsafeRepository }
            files.append(try workingFile(at: path, before: parent.files[path]))
        }
        return files.sorted { $0.id.lexicographicallyPrecedes($1.id) }
    }

    private func changedPath(_ entry: git_status_entry) throws -> String {
        guard let delta = entry.index_to_workdir?.pointee else { throw GitFailure.unsafeRepository }
        let path = delta.status == GIT_DELTA_DELETED ? delta.old_file.path : delta.new_file.path
        guard let path, let value = String(validatingUTF8: path) else { throw GitFailure.unsafeRepository }
        return value
    }

    func workingFile(at path: String, before: GitTree.Blob?) throws -> GitCommitReview.File {
        try GitPaths.validateName(path)
        try GitPaths.requireSafeParents(path, root: root)
        let url = root.appending(path: path)
        guard let kind = try GitPaths.itemKind(url) else {
            guard before != nil else { throw GitFailure.staleReview }
            return .init(path: path, before: before, after: nil, rawID: nil)
        }
        guard kind == .typeRegular else { throw GitFailure.unsafeRepository }
        let next = try GitTree.Blob(path: path, root: root, repo: raw)
        var identifier = git_oid()
        try checkGit(git_repository_hashfile(&identifier, raw, path, GIT_OBJECT_BLOB, ""))
        return .init(path: path, before: before, after: next, rawID: gitID(identifier))
    }
}

extension GitTree {
    func requireSameFiles(as other: Self) throws {
        guard files.count == other.files.count else { throw GitFailure.dirty }
        for (path, blob) in files {
            guard let index = other.files.index(forKey: path), path.utf8.elementsEqual(other.files[index].key.utf8),
                  other.files[index].value == blob else { throw GitFailure.dirty }
        }
    }
}
