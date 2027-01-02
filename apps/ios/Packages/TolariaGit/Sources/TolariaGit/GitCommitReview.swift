import CLibgit2
import Foundation

/// A review describes a single checkout, parent, index and set of working
/// files. Paths preserve Git's exact byte spelling, including Unicode forms.
public struct GitCommitReview: Equatable, Sendable {
    public struct File: Identifiable, Equatable, Sendable {
        public var id: Data { Data(path.utf8) }
        public let path: String
        public var kind: GitPulse.File.Kind {
            if before == nil { return .added }
            return after == nil ? .deleted : .modified
        }

        let before: GitTree.Blob?
        let after: GitTree.Blob?
        let rawID: String?

        public static func == (lhs: Self, rhs: Self) -> Bool {
            lhs.id == rhs.id && lhs.before == rhs.before && lhs.after == rhs.after && lhs.rawID == rhs.rawID
        }
    }

    public let branch: String
    public let files: [File]
    let base: GitCommitBase

    public func selection(paths: Set<String>) throws -> GitCommitSelection {
        guard !paths.isEmpty else { throw GitFailure.noChanges }
        let ids = Set(paths.map { Data($0.utf8) })
        let chosen = files.filter { ids.contains($0.id) }
        guard chosen.count == ids.count else { throw GitFailure.staleReview }
        return GitCommitSelection(review: self, chosen: chosen)
    }
}

public struct GitCommitSelection: Equatable, Sendable {
    let review: GitCommitReview
    let chosen: [GitCommitReview.File]
    public var paths: Set<String> { Set(chosen.map(\.path)) }
    public var remainingPaths: Set<String> { Set(review.files.map(\.path)).subtracting(paths) }
    public var isComplete: Bool { chosen.count == review.files.count }
}

extension GitClient {
    public func commitReview(at root: URL) throws -> GitCommitReview {
        try perform { try GitRepository(root: root, readOnly: true).commitReview() }
    }

    public func commitPreview(
        at root: URL, review: GitCommitReview, file: GitCommitReview.File
    ) throws -> GitPulse.Preview {
        try perform {
            guard review.files.contains(file) else { throw GitFailure.staleReview }
            let repo = try GitRepository(root: root, readOnly: true)
            try review.base.verify(repo)
            let before = try repo.preview(file.before?.id)
            let after = try repo.workingPreview(file)
            try review.base.verify(repo)
            return GitPulse.Preview(before: before, after: after)
        }
    }

    /// This operation is always local. A partial selection intentionally
    /// leaves a dirty worktree, so it cannot be followed by checkout.
    public func commit(
        at root: URL, message: String, author: GitAuthor, selection: GitCommitSelection,
        protecting local: Set<String> = [], allowing approval: GitUploadReview? = nil
    ) throws -> String {
        guard !message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              !message.utf8.contains(0) else { throw GitFailure.emptyMessage }
        return try perform {
            let repo = try GitRepository(root: root, readOnly: true)
            return try repo.publish(selection, message: message, author: author, protecting: local, allowing: approval)
        }
    }
}

private extension GitRepository {
    func workingPreview(_ file: GitCommitReview.File) throws -> GitPreview? {
        guard try workingFile(at: file.path, before: file.before) == file else { throw GitFailure.staleReview }
        guard let rawID = file.rawID else { return .deleted }
        let url = root.appending(path: file.path)
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        let bytes = try handle.read(upToCount: 32_001) ?? Data()
        guard bytes.count <= 32_000 else { return nil }
        guard try GitSelectedBlob.id(bytes, in: self) == rawID else { throw GitFailure.staleReview }
        guard !bytes.contains(0), let text = String(data: bytes, encoding: .utf8) else { return .binary }
        return .text(text, truncated: false)
    }
}
