import CLibgit2

public struct GitProgress: Equatable, Sendable {
    public enum Phase: Sendable { case clone, fetch, push }

    public let phase: Phase
    public let completed: Int
    /// Zero means Git has not yet advertised a total.
    public let total: Int
}

public typealias GitProgressHandler = @Sendable (GitProgress) -> Void

/// Emits only object counts, never remote messages or file names.
struct GitProgressReporter {
    let sink: GitProgressHandler?
    private var phase: GitProgress.Phase = .clone
    private var lastPercent = -1

    init(_ sink: GitProgressHandler?) {
        self.sink = sink
    }

    mutating func begin(_ phase: GitProgress.Phase) throws {
        self.phase = phase
        lastPercent = -1
        sink?(GitProgress(phase: phase, completed: 0, total: 0))
        try Task.checkCancellation()
    }

    mutating func report(completed: UInt32, total: UInt32) -> Int32 {
        if Task.isCancelled { return GIT_EUSER.rawValue }
        guard let sink, total > 0 else { return 0 }
        let count = min(Int(completed), Int(total))
        let percent = count * 100 / Int(total)
        guard percent > lastPercent else { return 0 }
        lastPercent = percent
        sink(GitProgress(phase: phase, completed: count, total: Int(total)))
        return Task.isCancelled ? GIT_EUSER.rawValue : 0
    }
}
