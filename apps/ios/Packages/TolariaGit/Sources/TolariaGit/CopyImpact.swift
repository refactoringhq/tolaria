import CLibgit2
import Foundation

public struct CopyImpact: Sendable, Equatable {
    public let modified: Bool
    public let unpublished: Bool
    public let privateFiles: Bool
    let tip: String
}

extension GitClient {
    /// Compare against the last known upstream on disk. A missing upstream is unknown, never clean.
    public func removalImpact(at root: URL) throws -> CopyImpact {
        try perform {
            let repo = try GitRepository(root: root, readOnly: true)
            let branch = try repo.currentBranch()
            let head = try repo.reference("HEAD")
            let tracking = try repo.reference("refs/remotes/origin/" + branch)
            let history = GitHistory(branch: branch, local: head, incoming: tracking)
            let unpublished = try history.compare(repo.raw).ahead > 0
            return try CopyImpact(modified: repo.isDirty(), unpublished: unpublished,
                                  privateFiles: repo.hasPrivateFiles(), tip: gitID(head))
        }
    }
}

private extension GitRepository {
    func hasPrivateFiles() throws -> Bool {
        var options = git_status_options()
        try checkGit(git_status_options_init(&options, UInt32(GIT_STATUS_OPTIONS_VERSION)))
        options.flags = GIT_STATUS_INCLUDE_IGNORED.rawValue | GIT_STATUS_RECURSE_IGNORED_DIRS.rawValue
        options.update_index = GIT_INDEX_UPDATE_NONE
        var status: OpaquePointer?
        try checkGit(git_status_workdir(&status, raw, &options))
        defer { git_status_free(status) }
        for index in 0..<git_status_entrycount(status) {
            guard let item = git_status_byindex(status, index) else { throw GitFailure.unsafeRepository }
            if item.pointee.status.rawValue & GIT_STATUS_IGNORED.rawValue != 0 { return true }
        }
        return false
    }
}
