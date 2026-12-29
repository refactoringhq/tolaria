import Foundation
import os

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
        index: FolderIndex, review: LinkedConflictReview? = nil, choices: [String: String] = [:],
        duringMerge: @MainActor (FolderReader) async -> Void = { _ in }
    ) async throws -> FolderOutcome {
        let session = try LinkedWorkspaceStore(home: home).session(root.absoluteString)
        guard session.isLinked else { throw CocoaError(.fileNoSuchFile) }
        let store = try managedWorkspaceText(root.absoluteString, home: home)
        let recovered = try store.recover()
        if let review { try session.resolveConflicts(review, choices: choices) }
        do {
            let changed = try await merge(session, root: store.root, duringMerge)
            let refresh = try recovered || changed || review != nil || !index.matches(session)
            return FolderOutcome(needsRefresh: refresh, review: nil)
        } catch LinkedWorkspaceError.conflict {
            // A late conflict may follow successful incoming replacements.
            let review = try session.reviewConflicts()
            guard !review.files.isEmpty else { throw WorkspaceFileError.externalChange }
            return FolderOutcome(needsRefresh: true, review: review)
        }
    }

    private func merge(
        _ session: LinkedWorkspaceSession, root: URL, _ publish: @MainActor (FolderReader) async -> Void
    ) async throws -> Bool {
        try requireWorkspaceMutationRoot(root)
        let reader = FolderReader(root: root)
        defer { reader.close() }
        await publish(reader)
        try Task.checkCancellation()
        return try session.sync()
    }
}

/// A selected Markdown file in the app copy can be read across atomic provider
/// replacements. This short-lived access cannot start recovery or a write.
struct FolderReader: Sendable {
    let root: URL
    private let open = OSAllocatedUnfairLock(initialState: true)

    fileprivate init(root: URL) { self.root = root }
    fileprivate func close() { open.withLock { $0 = false } }

    var active: Bool { open.withLock { $0 } }

    func read(_ path: String) throws -> String {
        guard active, path.isMarkdownPath else { throw WorkspaceFileError.invalidPath }
        try requireWorkspaceMutationRoot(root)
        let file = try CoordinatedWorkspaceFile(root: root).read(path)
        guard active else { throw CancellationError() }
        guard let source = workspaceUTF8(file.data) else {
            throw CocoaError(.fileReadInapplicableStringEncoding)
        }
        return source
    }
}
