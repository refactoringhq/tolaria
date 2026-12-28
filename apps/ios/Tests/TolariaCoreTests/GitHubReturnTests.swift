import XCTest
@testable import TolariaCore

final class GitHubReturnTests: XCTestCase {
    func testInterruptedIdentificationDoesNotRequestAnotherCodeOrSaveAnUnverifiedSession() async throws {
        let wire = FixtureHTTP([.json(Fixtures.code), .json(Fixtures.grant), .offline, .json(Fixtures.identity)])
        let store = FixtureStore()
        let account = GitHubAccount(transport: wire, storage: store, clock: FixtureClock())
        let code = try await account.begin()
        await wire.interrupt {
            await wire.interrupt {
                await wire.interrupt {
                    XCTAssertNil(try store.read())
                    await MainActor.run {
                        XCTAssertTrue(code.progress.approved)
                        XCTAssertEqual(code.progress.warning, GitHubError.network.messageKey)
                    }
                }
            }
        }
        try await account.finish(code)
        let paths = await wire.sent.map { $0.url?.path }
        XCTAssertEqual(paths, ["/login/device/code", "/login/oauth/access_token", "/user", "/user"])
        XCTAssertEqual(try store.read()?.userID, 42)
        await MainActor.run { XCTAssertNil(code.progress.warning) }
    }

    func testResumeDuringRequestPreservesSlowDownButSkipsNetworkBackoff() async throws {
        let wire = FixtureHTTP([
            .json(Fixtures.code), .json(#"{"error":"slow_down"}"#), .offline,
            .json(Fixtures.grant), .json(Fixtures.identity)
        ])
        let clock = FixtureClock()
        let account = GitHubAccount(transport: wire, storage: FixtureStore(), clock: clock)
        let code = try await account.begin()
        await wire.interrupt {
            await wire.interrupt { await code.polling.resume() }
        }
        try await account.finish(code)
        let waits = await clock.waits
        XCTAssertEqual(waits, [5, 10, 10])
    }

    func testReturnInterruptsSleepOnceAndCancellationStopsPolling() async throws {
        let clock = PausedPollClock()
        let signal = GitHubPollWait()
        let deadline = Date().addingTimeInterval(120)
        let attempt = Task { try await signal.wait(clock, until: deadline, minimum: 5, interval: 30) }
        let timeout = Task {
            try await Task.sleep(for: .seconds(3))
            await clock.finish()
        }
        defer { timeout.cancel() }
        var events = clock.events.makeAsyncIterator()
        let initial = await events.next()
        XCTAssertEqual(initial, 30)
        await signal.resume()
        let ready = try await attempt.value
        XCTAssertTrue(ready)
        let remainder = await events.next()
        XCTAssertEqual(remainder, 3)
        let next = Task { try await signal.wait(clock, until: deadline, minimum: 5, interval: 30) }
        let second = await events.next()
        XCTAssertEqual(second, 30)
        next.cancel()
        do {
            _ = try await next.value
            XCTFail("Cancelled poll continued")
        } catch is CancellationError {}
    }

    func testPendingResponseRestoresNormalCadenceAfterConnectivityReturns() async throws {
        let wire = FixtureHTTP([
            .json(Fixtures.code), .offline, .json(#"{"error":"authorization_pending"}"#),
            .json(Fixtures.grant), .json(Fixtures.identity)
        ])
        let clock = FixtureClock()
        let account = GitHubAccount(transport: wire, storage: FixtureStore(), clock: clock)
        let code = try await account.begin()
        await wire.interrupt {
            await wire.interrupt {
                await MainActor.run {
                    XCTAssertFalse(code.progress.approved)
                    XCTAssertEqual(code.progress.warning, GitHubError.network.messageKey)
                }
                await wire.interrupt {
                    await MainActor.run {
                        XCTAssertFalse(code.progress.approved)
                        XCTAssertNil(code.progress.warning)
                    }
                }
            }
        }
        try await account.finish(code)
        let waits = await clock.waits
        XCTAssertEqual(waits, [5, 10, 5])
    }

    func testNetworkLossCannotPutApprovedCodeToSleepUntilExpiry() async throws {
        let challenge = Fixtures.code.replacingOccurrences(of: "60", with: "70")
        let wire = FixtureHTTP([
            .json(challenge), .offline, .offline, .offline, .json(Fixtures.grant), .json(Fixtures.identity)
        ])
        let clock = FixtureClock()
        let account = GitHubAccount(transport: wire, storage: FixtureStore(), clock: clock)
        let code = try await account.begin()
        let session = try await account.finish(code)
        XCTAssertEqual(session.userID, 42)
        let waits = await clock.waits
        XCTAssertEqual(waits, [5, 10, 20, 30])
    }
}

private actor PausedPollClock: GitHubClock {
    private let stream = AsyncStream<TimeInterval>.makeStream()
    nonisolated var events: AsyncStream<TimeInterval> { stream.stream }
    private var time = Date()

    func now() -> Date { time }

    func finish() { stream.continuation.finish() }

    func sleep(seconds: TimeInterval) async throws {
        stream.continuation.yield(seconds)
        if seconds == 30 {
            time.addTimeInterval(2)
            try await Task.sleep(for: .seconds(4))
        } else {
            time.addTimeInterval(seconds)
        }
    }
}
