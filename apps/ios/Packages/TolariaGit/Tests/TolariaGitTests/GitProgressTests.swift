#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitProgressTests: XCTestCase {
    func testCloneFetchAndPushAnnounceProgressEvenForSmallRepositories() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let (events, continuation) = AsyncStream<GitProgress>.makeStream()
        try await vault.client.clone(remote: vault.origin, to: vault.root) { continuation.yield($0) }
        try vault.save("Local")
        _ = try await vault.commit()
        _ = try await vault.client.sync(at: vault.root, remote: vault.origin, author: vault.author) {
            continuation.yield($0)
        }
        continuation.finish()
        var phases: [GitProgress.Phase] = []
        for await event in events {
            XCTAssertGreaterThanOrEqual(event.completed, 0)
            XCTAssertLessThanOrEqual(event.completed, event.total)
            if phases.last != event.phase { phases.append(event.phase) }
        }
        XCTAssertEqual(phases, [.clone, .fetch, .push])
    }

    func testCancellationNeverPublishesPartialClone() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let operation = Task {
            try await vault.client.clone(remote: vault.origin, to: vault.root) { _ in
                withUnsafeCurrentTask { $0?.cancel() }
            }
        }
        do {
            try await operation.value
            XCTFail("Published canceled clone")
        } catch is CancellationError {}
        XCTAssertFalse(FileManager.default.fileExists(atPath: vault.root.path))
    }
}
#endif
