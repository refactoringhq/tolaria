import CLibgit2
import Foundation

public struct GitAuthor: Sendable {
    let name: String
    let email: String

    public init(name: String, email: String) {
        self.name = name
        self.email = email
    }
}

public enum GitSync: Equatable, Sendable {
    case unchanged
    case pushed
    case updated
    case conflicts(GitReview)
}

public enum GitChoice: Sendable {
    case local
    case remote
    case both
}

public struct GitReview: Equatable, Sendable {
    public let paths: [String]
    let local: String
    let remote: String
}

public struct GitResolution: Sendable {
    let review: GitReview
    let choices: [String: GitChoice]

    public init(review: GitReview, choices: [String: GitChoice]) {
        self.review = review
        self.choices = choices
    }
}

public enum GitFailure: Error, Equatable, Sendable {
    case invalidRemote
    case destinationExists
    case authentication
    case dirty
    case emptyMessage
    case noChanges
    case unsafeRepository
    case staleReview
    case remoteChanged
    case rejected
    case unsupportedConflict
    case operation(Int32)
}

// Never forward libgit2's free-form errors to UI, logs or analytics.
private let knownFailures: [Int32: GitFailure] = [
    GIT_EAUTH.rawValue: .authentication,
    GIT_ENONFASTFORWARD.rawValue: .remoteChanged,
    GIT_EMODIFIED.rawValue: .dirty,
    GIT_ECONFLICT.rawValue: .dirty,
    GIT_EUNCHANGED.rawValue: .noChanges
]

func checkGit(_ status: Int32) throws {
    if status != 0 { throw knownFailures[status] ?? GitFailure.operation(status) }
}

func gitID(_ value: git_oid) -> String {
    var copy = value
    return String(cString: git_oid_tostr_s(&copy))
}

extension GitAuthor {
    func withSignature<T>(_ perform: (UnsafePointer<git_signature>) throws -> T) throws -> T {
        var signature: UnsafeMutablePointer<git_signature>?
        try checkGit(git_signature_now(&signature, name, email))
        guard let signature else { throw GitFailure.unsafeRepository }
        defer { git_signature_free(signature) }
        return try perform(UnsafePointer(signature))
    }
}
