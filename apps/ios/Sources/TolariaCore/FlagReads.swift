import Foundation

/// A queue belongs to one Workspace. The caller offers only the leading
/// group of independent note edits. A shared operation, Retry or a new vault ends it.
@MainActor
final class FlagReads {
    typealias Read = @Sendable (FlagEdit, VaultDisk) async throws -> PreparedFlag
    struct Ready {
        let id: UUID
        let value: Result<PreparedListEdit, Error>
    }

    private let read: Read
    private let timeout: Duration
    private var generation = UUID()
    private var timers: [UUID: Task<Void, Never>] = [:]
    private var owners: [String: UUID] = [:]
    private var workers: [UUID: Task<Void, Never>] = [:]
    private var ready: [Ready] = []
    private var listener: CheckedContinuation<Ready, Error>?

    init(timeout: Duration = .seconds(12), read: @escaping Read = { try await PreparedFlag($0, on: $1) }) {
        self.timeout = timeout
        self.read = read
    }

    func start(_ id: UUID, flag: FlagEdit, on disk: VaultDisk) {
        guard let batch = ListReadBatch(.flag(flag)) else { return }
        start([(id, batch)], on: disk)
    }

    func start(_ jobs: [(UUID, ListReadBatch)], on disk: VaultDisk) {
        for (id, batch) in ListReadBatch.eligible(jobs) {
            guard workers[id] == nil, batch.paths.allSatisfy({ owners[$0] == nil }) else { continue }
            for path in batch.paths { owners[path] = id }
            prepare(id, batch: batch, disk: disk)
        }
    }

    private func prepare(_ id: UUID, batch: ListReadBatch, disk: VaultDisk) {
        timers[id] = Task { [weak self, timeout] in
            try? await Task.sleep(for: timeout)
            guard !Task.isCancelled else { return }
            self?.workers[id]?.cancel()
            self?.complete(Ready(id: id, value: .failure(CocoaError(.fileReadUnknown))))
        }
        workers[id] = Task { [weak self, read] in
            let value: Result<PreparedListEdit, Error>
            do {
                value = .success(try await PreparedListEdit(batch, on: disk, read: read))
            } catch {
                value = .failure(error)
            }
            guard !Task.isCancelled else { return }
            self?.complete(Ready(id: id, value: value))
        }
    }

    func next() async throws -> Ready {
        let current = generation
        return try await withTaskCancellationHandler {
            try await takeReady()
        } onCancel: {
            Task { @MainActor in
                if current == self.generation { self.clear() }
            }
        }
    }

    private func takeReady() async throws -> Ready {
        guard !workers.isEmpty else { throw CancellationError() }
        let result: Ready
        if ready.isEmpty {
            result = try await withCheckedThrowingContinuation { listener = $0 }
        } else {
            result = ready.removeFirst()
        }
        workers[result.id] = nil
        owners = owners.filter { $0.value != result.id }
        return result
    }

    func clear() {
        generation = UUID()
        for timer in timers.values { timer.cancel() }
        timers.removeAll()
        for worker in workers.values { worker.cancel() }
        workers.removeAll()
        owners.removeAll()
        ready.removeAll()
        listener?.resume(throwing: CancellationError())
        listener = nil
    }

    private func complete(_ result: Ready) {
        timers.removeValue(forKey: result.id)?.cancel()
        guard let listener else { return ready.append(result) }
        self.listener = nil
        listener.resume(returning: result)
    }
}
