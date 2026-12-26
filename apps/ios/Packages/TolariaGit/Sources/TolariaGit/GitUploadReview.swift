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
        guard !matches.isEmpty else {
            if approval != nil { throw GitFailure.staleReview }
            return
        }
        let review = Self(parent: head?.commit, contents: matches.mapValues(\.id))
        guard approval == review else { throw review }
    }
}
