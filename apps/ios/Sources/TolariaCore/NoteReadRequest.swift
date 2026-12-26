import Foundation
import Observation

/// Owns one selection, including the time spent flushing its predecessor.
/// Retiring a selection never cancels a draft write or a vault recovery.
@MainActor @Observable
final class NoteReadRequest {
    private(set) var waiting = false
    private var cancelled = false
    private var started = false
    @ObservationIgnored private var waiter: CheckedContinuation<Result<String, Error>, Never>?
    @ObservationIgnored private var reader: Task<Void, Never>?
    @ObservationIgnored private var timer: Task<Void, Never>?

    func cancel() {
        cancelled = true
        finish(.failure(CancellationError()))
    }

    func check() throws {
        try Task.checkCancellation()
        if cancelled { throw CancellationError() }
    }

    func load(
        timeout: Duration = .seconds(10), _ read: @escaping @Sendable () async throws -> String
    ) async throws -> String {
        try check()
        guard !started else { throw CancellationError() }
        started = true
        let result = await withTaskCancellationHandler {
            await run(timeout: timeout, read)
        } onCancel: {
            Task { @MainActor in self.cancel() }
        }
        try check()
        return try result.get()
    }

    private func run(
        timeout: Duration, _ read: @escaping @Sendable () async throws -> String
    ) async -> Result<String, Error> {
        await withCheckedContinuation { continuation in
            waiter = continuation
            waiting = true
            reader = Task { [weak self] in
                do {
                    try Task.checkCancellation()
                    let source = try await read()
                    self?.finish(.success(source))
                } catch {
                    self?.finish(.failure(error))
                }
            }
            timer = Task { [weak self] in
                try? await Task.sleep(for: timeout)
                if !Task.isCancelled { self?.finish(.failure(CocoaError(.fileReadUnknown))) }
            }
        }
    }

    private func finish(_ result: Result<String, Error>) {
        guard let waiter else { return }
        self.waiter = nil
        waiting = false
        timer?.cancel()
        reader?.cancel()
        timer = nil
        reader = nil
        waiter.resume(returning: result)
    }
}
