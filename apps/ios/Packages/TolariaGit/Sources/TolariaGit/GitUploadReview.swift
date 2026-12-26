import Foundation

/// Permission covers only the proposed Git blobs, never a future revision of a file.
/// Check the in-memory index before writing either the index or a commit.
public struct GitUploadReview: Error, Equatable, Sendable {
    private let contents: [String: String]

    public var paths: [String] { contents.keys.sorted() }

    static func check(_ tree: GitTree, protecting local: Set<String>, allowing approval: Self?) throws {
        let protected = Set(local.map { $0.lowercased() })
        let matches = tree.files.filter { protected.contains($0.key.lowercased()) }
        guard !matches.isEmpty else {
            if approval != nil { throw GitFailure.staleReview }
            return
        }
        let review = Self(contents: matches.mapValues(\.id))
        guard approval == review else { throw review }
    }
}
