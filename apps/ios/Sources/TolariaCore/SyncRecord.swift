import Foundation

struct SyncSchedule: Equatable {
    let idle: Int?
    let poll: Int?

    init(git: Bool, linked: Bool, autoGit: Bool) {
        if linked {
            idle = 5
            poll = 60
        } else {
            idle = git && autoGit ? 30 : nil
            poll = git && autoGit ? 120 : nil
        }
    }

    func retry(afterFailures count: Int) -> Int {
        let exponent = min(4, max(1, count) - 1)
        return min(300, 30 << exponent)
    }
}

struct PendingPath: Codable, Equatable, Sendable {
    let path: String
    let revision: Int

    var valid: Bool {
        guard path == path.trimmingCharacters(in: .whitespacesAndNewlines),
              !path.contains("://"), !path.contains("\\"), !path.contains("\0") else { return false }
        let parts = path.split(separator: "/", omittingEmptySubsequences: false)
        return !parts.isEmpty && parts.allSatisfy { !["", ".", ".."].contains($0) }
    }
}

struct SyncRecord: Codable, Equatable, Sendable {
    enum Status: String, Codable { case local, pending, committed, synced, diverged, failed, saveFailed }
    enum Phase: String, Codable { case checkpoint, fetch, checkout, push, clone }
    enum Failure: String, Codable { case retry, authentication, conflict, local }

    var status = Status.pending
    var phase: Phase?
    var error: Failure?
    var lastSuccessAt: Double?
    var lastFailureAt: Double?
    var lastCommitId: String?
    var pendingRevision = 0
    var pendingPaths = [PendingPath]()
    private(set) var localOnlyPaths = Set<String>()

    var lastSuccess: Date? { lastSuccessAt.map { Date(timeIntervalSince1970: $0 / 1000) } }

    init() {}

    func pending(_ path: String) -> Bool {
        pendingPaths.contains { path == $0.path || path.hasPrefix($0.path + "/") }
    }

    mutating func mark(_ paths: [String]) {
        pendingRevision += 1
        let changed = Set(paths)
        pendingPaths.removeAll { changed.contains($0.path) }
        let additions = changed.sorted().map { PendingPath(path: $0, revision: pendingRevision) }
        pendingPaths += additions.filter(\.valid)
        if status != .diverged { status = .pending }
    }

    /// Checkpoints from before hydration cannot acknowledge a recovered vault's revisions.
    mutating func mergeUnverified(_ changes: SyncRecord) {
        localOnlyPaths.formUnion(changes.localOnlyPaths)
        mark(changes.pendingPaths.map(\.path))
        if changes.status == .diverged { status = .diverged }
    }

    /// Ignored files remain visible in the history, but are never scheduled for upload.
    mutating func classifyLocalFiles(_ ignored: Set<String>, through checkpoint: Int) {
        let newer = pendingPaths.filter { $0.revision > checkpoint }
        let excluded = ignored.filter { path in
            validLocalPath(path) && !newer.contains { path == $0.path || path.hasPrefix($0.path + "/") }
        }
        localOnlyPaths = excluded
        pendingPaths.removeAll { $0.revision <= checkpoint && excluded.contains($0.path) }
    }

    /// Local history covers only this revision. Network delivery still has to succeed.
    /// A partial commit leaves work on disk, even when the remaining changes
    /// came from another editor and have no corresponding app revision.
    mutating func recordCommit(
        _ sha: String, through checkpoint: Int, including paths: Set<String>? = nil, remaining: Set<String> = []
    ) {
        if let paths {
            acknowledgePartial(paths, remaining: remaining, through: checkpoint)
        } else {
            pendingPaths.removeAll { $0.revision <= checkpoint }
        }
        lastCommitId = String(sha.prefix(8))
        phase = nil
        // A local checkpoint says nothing about the remote versions under review.
        guard status != .diverged else { return }
        status = paths == nil && pendingPaths.isEmpty ? .committed : .pending
        // Saving locally cannot verify access to the remote repository.
        if error != .authentication { error = nil }
    }

    mutating func interruptGit(hasLedger: Bool = true) {
        phase = nil
        guard status != .diverged, status != .saveFailed else { return }
        // Legacy histories without revision data cannot confirm a clean local commit.
        let unpublished = hasLedger && status == .committed && pendingPaths.isEmpty
        status = unpublished ? .committed : .pending
    }

    mutating func recordFailure(_ kind: Failure, at date: Date) {
        // A failed retry can change the latest error without resolving an earlier conflict.
        status = status == .diverged || kind == .conflict ? .diverged : .failed
        // A dirty tree or a local upload review can stop Git before it checks credentials.
        let preflight = phase == nil || phase == .checkpoint
        let blockedBeforeLogin = preflight && kind == .local
        if !blockedBeforeLogin || error != .authentication { error = kind }
        phase = nil
        lastFailureAt = date.timeIntervalSince1970 * 1000
    }

    /// Pairing permits a retry. Only a successful transfer can acknowledge edits.
    mutating func didAuthorizeGitHub() {
        guard error == .authentication, phase == nil,
              status == .failed || status == .pending || status == .committed else { return }
        error = nil
        if status == .failed { status = .pending }
    }

    mutating func acknowledge(_ checkpoint: Int, at date: Date, excluding ignored: Set<String>? = nil) {
        if let ignored { classifyLocalFiles(ignored, through: checkpoint) }
        pendingPaths.removeAll { $0.revision <= checkpoint }
        lastSuccessAt = date.timeIntervalSince1970 * 1000
        let completed: Status = localOnlyPaths.isEmpty ? .synced : .local
        status = pendingPaths.isEmpty ? completed : .pending
        phase = nil
        error = nil
    }
}

extension SyncRecord {
    private enum Key: CodingKey {
        case status, phase, error, lastSuccessAt, lastFailureAt, lastCommitId, pendingRevision, pendingPaths
        case localOnlyPaths
    }

    // The React Native reader requires explicit nulls for unavailable values.
    func encode(to encoder: Encoder) throws {
        var data = encoder.container(keyedBy: Key.self)
        try data.encode(status, forKey: .status)
        try data.encode(phase, forKey: .phase)
        try data.encode(error, forKey: .error)
        try data.encode(lastSuccessAt, forKey: .lastSuccessAt)
        try data.encode(lastFailureAt, forKey: .lastFailureAt)
        try data.encode(lastCommitId, forKey: .lastCommitId)
        try data.encode(pendingRevision, forKey: .pendingRevision)
        try data.encode(pendingPaths, forKey: .pendingPaths)
        if !localOnlyPaths.isEmpty {
            try data.encode(localOnlyPaths.sorted(), forKey: .localOnlyPaths)
        }
    }

    init(from decoder: Decoder) throws {
        let data = try decoder.container(keyedBy: Key.self)
        status = try data.decode(Status.self, forKey: .status)
        phase = try data.decode(Phase?.self, forKey: .phase)
        error = try data.decode(Failure?.self, forKey: .error)
        lastSuccessAt = try data.decode(Double?.self, forKey: .lastSuccessAt)
        lastFailureAt = try data.decodeIfPresent(Double.self, forKey: .lastFailureAt)
        lastCommitId = try data.decode(String?.self, forKey: .lastCommitId)
        if data.contains(.pendingRevision) || data.contains(.pendingPaths) {
            pendingRevision = try data.decode(Int.self, forKey: .pendingRevision)
            pendingPaths = try data.decode([PendingPath].self, forKey: .pendingPaths)
        }
        localOnlyPaths = try data.decodeIfPresent(Set<String>.self, forKey: .localOnlyPaths) ?? []
        try validate()
        restore(hasLedger: data.contains(.pendingRevision))
    }

    private mutating func restore(hasLedger: Bool) {
        if status == .synced, !localOnlyPaths.isEmpty { status = .local }
        if phase != nil { interruptGit(hasLedger: hasLedger) }
        // Older clients can retain only the error after a failure or interruption.
        if error == .conflict, status == .pending || status == .failed { status = .diverged }
    }

    /// Compare what a relaunch would restore without interrupting the live transfer.
    func restores(as saved: SyncRecord?) -> Bool {
        guard let saved else { return false }
        var expected = self
        expected.restore(hasLedger: true)
        guard expected == saved else { return false }
        // Swift String equality folds canonically equivalent spellings. Git paths are bytes.
        return pendingPaths.elementsEqual(saved.pendingPaths) { $0.path.utf8.elementsEqual($1.path.utf8) }
            && localOnlyPaths.allSatisfy { path in
                guard let index = saved.localOnlyPaths.firstIndex(of: path) else { return false }
                return path.utf8.elementsEqual(saved.localOnlyPaths[index].utf8)
            }
    }

    private func validate() throws {
        guard (lastSuccessAt ?? 0) >= 0, (lastFailureAt ?? 0) >= 0,
              (0...9_007_199_254_740_991).contains(pendingRevision),
              pendingPaths.allSatisfy(validRevision),
              localOnlyPaths.allSatisfy(validLocalPath) else { throw CocoaError(.fileReadCorruptFile) }
        if let lastCommitId,
           lastCommitId.range(of: #"^[a-f0-9]{8,40}\z"#, options: .regularExpression) == nil {
            throw CocoaError(.fileReadCorruptFile)
        }
    }

    private func validLocalPath(_ path: String) -> Bool {
        guard !path.contains("\0"), !path.contains("\\") else { return false }
        let parts = path.split(separator: "/", omittingEmptySubsequences: false)
        return parts.allSatisfy { !["", ".", "..", ".git"].contains($0.lowercased()) }
    }

    private func validRevision(_ value: PendingPath) -> Bool {
        value.valid && value.revision > 0 && value.revision <= pendingRevision
    }
}
