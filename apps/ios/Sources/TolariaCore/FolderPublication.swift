import Foundation

struct FolderOutcome: Sendable {
    let needsRefresh: Bool
    let review: LinkedConflictReview?
}

/// Run the coordinated pass off the main actor. Resolving a review or finishing
/// a journal can change local bytes before the subsequent merge even begins.
actor FolderPublication {
    let home: URL
    let root: URL

    init(home: URL, root: URL) {
        self.home = home
        self.root = root
    }

    func run(
        index: FolderIndex, review: LinkedConflictReview? = nil, choices: [String: String] = [:]
    ) throws -> FolderOutcome {
        let session = try LinkedWorkspaceStore(home: home).session(root.absoluteString)
        guard session.isLinked else { throw CocoaError(.fileNoSuchFile) }
        let recovered = try managedWorkspaceText(root.absoluteString, home: home).recover()
        if let review { try session.resolveConflicts(review, choices: choices) }
        do {
            let changed = try session.sync()
            let refresh = try recovered || changed || review != nil || !index.matches(session)
            return FolderOutcome(needsRefresh: refresh, review: nil)
        } catch LinkedWorkspaceError.conflict {
            // A late conflict may follow successful incoming replacements.
            return FolderOutcome(needsRefresh: true, review: try session.reviewConflicts())
        }
    }
}
