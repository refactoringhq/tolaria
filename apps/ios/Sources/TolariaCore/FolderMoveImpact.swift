import Foundation

/// Preview the same inbound and outbound rewrites as the move planner.
/// Counting by source note also includes affected notes outside the folder.
struct FolderMoveImpact: Equatable, Sendable {
    let source: String
    let destination: String

    func rewrittenNotes(in library: Library, assets: [String], alias: String?) throws -> Set<String> {
        try Task.checkCancellation()
        let paths = Set(library.notes.map(\.path)).union(assets)
        let prefix = source + "/"
        let relocated = paths.reduce(into: [String: String]()) { result, path in
            if path.hasPrefix(prefix) { result[path] = destination + path.dropFirst(source.count) }
        }
        try Task.checkCancellation()
        let rewrite = VaultLinkRewrite(library: library, filePaths: paths, alias: alias, moved: relocated)
        return try Set(rewrite.edits().map(\.oldPath))
    }
}
