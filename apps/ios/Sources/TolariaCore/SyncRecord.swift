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
        status = .pending
    }

    mutating func acknowledge(_ checkpoint: Int, at date: Date) {
        pendingPaths.removeAll { $0.revision <= checkpoint }
        lastSuccessAt = date.timeIntervalSince1970 * 1000
        status = pendingPaths.isEmpty ? .synced : .pending
        phase = nil
        error = nil
    }
}

extension SyncRecord {
    private enum Key: CodingKey {
        case status, phase, error, lastSuccessAt, lastFailureAt, lastCommitId, pendingRevision, pendingPaths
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
        try validate()
        if phase != nil {
            phase = nil
            status = .pending
        }
    }

    private func validate() throws {
        guard (lastSuccessAt ?? 0) >= 0, (lastFailureAt ?? 0) >= 0,
              (0...9_007_199_254_740_991).contains(pendingRevision),
              pendingPaths.allSatisfy(validRevision) else { throw CocoaError(.fileReadCorruptFile) }
        if let lastCommitId,
           lastCommitId.range(of: #"^[a-f0-9]{8,40}\z"#, options: .regularExpression) == nil {
            throw CocoaError(.fileReadCorruptFile)
        }
    }

    private func validRevision(_ value: PendingPath) -> Bool {
        value.valid && value.revision > 0 && value.revision <= pendingRevision
    }
}
