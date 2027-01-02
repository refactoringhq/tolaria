import Foundation

/// Permission covers the proposed blobs on the reviewed parent commit.
/// Check the in-memory index before writing either the index or a commit.
public struct GitUploadReview: Error, Equatable, Sendable {
    private let parent: String?
    private let contents: [String: String]

    public var paths: [String] { contents.keys.sorted() }

    static func check(
        _ tree: GitTree, against head: (commit: String, tree: GitTree)?,
        protecting local: Set<String>, allowing approval: Self?
    ) throws {
        let protected = Set(local.map { $0.lowercased() })
        let matches = tree.files.filter { path, blob in
            protected.contains(path.lowercased()) && head?.tree.files[path]?.id != blob.id
        }
        try verify(matches.mapValues(\.id), against: head?.commit, allowing: approval)
    }

    /// Check selected private blobs before libgit2's add-by-path can write
    /// even an unreachable copy to the local repository object database.
    static func check(_ selection: GitCommitSelection, protecting local: Set<String>, allowing approval: Self?) throws {
        let protected = Set(local.map { $0.lowercased() })
        var matches: [String: String] = [:]
        for file in selection.chosen where protected.contains(file.path.lowercased()) {
            if let next = file.after, file.before?.id != next.id { matches[file.path] = next.id }
        }
        try verify(matches, against: selection.review.base.head, allowing: approval)
    }

    private static func verify(_ matches: [String: String], against parent: String?, allowing approval: Self?) throws {
        guard !matches.isEmpty else {
            if approval != nil { throw GitFailure.staleReview }
            return
        }
        let review = Self(parent: parent, contents: matches)
        guard approval == review else { throw review }
    }
}
