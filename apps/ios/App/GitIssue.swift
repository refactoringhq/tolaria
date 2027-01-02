import Foundation
import TolariaGit

struct GitIssue {
    var kind = SyncRecord.Failure.local
    var key = "mobile.sync.local"
    var resetReview = false

    init(_ error: Error) {
        if let account = error as? GitHubError {
            key = account.messageKey
            switch account {
            case .network, .timeout: kind = .retry
            default: kind = .authentication
            }
        } else if let failure = error as? GitFailure {
            reflect(failure)
        }
    }

    private mutating func reflect(_ failure: GitFailure) {
        switch failure {
        case .authentication:
            key = "mobile.sync.authentication"
            kind = .authentication
        case .dirty:
            key = "mobile.git.uncommitted"
            resetReview = true
        case .noChanges: key = "git.commitMessage.noChanges"
        case .staleReview, .remoteChanged:
            key = "mobile.sync.stale"
            resetReview = true
        case .operation:
            key = "mobile.vaults.requestFailed"
            kind = .retry
        case .rejected, .unsupportedConflict:
            resetReview = true
        default: break
        }
    }
}
