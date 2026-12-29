import Foundation
import XCTest
@testable import TolariaCore

final class GitHubFlowTests: XCTestCase {
    func testAppDeviceGrantWaitsBacksOffAndReusesIssuedToken() async throws {
        let wire = FixtureHTTP([
            .json(Fixtures.code), .json(#"{"error":"authorization_pending"}"#),
            .json(#"{"error":"slow_down"}"#), .json(Fixtures.grant), .offline, .json(Fixtures.identity)
        ])
        let clock = FixtureClock()
        let store = FixtureStore()
        let account = GitHubAccount(clientID: "test-id", transport: wire, storage: store, clock: clock)
        let code = try await account.begin()
        XCTAssertEqual(code.userCode, "TEST-CODE")
        XCTAssertEqual(code.verificationURL.absoluteString, "https://github.com/login/device")
        let signed = try await account.finish(code)
        XCTAssertFalse(signed.needsReconnect)
        XCTAssertEqual(signed.userID, 42)
        XCTAssertEqual(signed.login, "sample")
        XCTAssertEqual(try store.read()?.login, "sample")
        let waits = await clock.waits
        XCTAssertEqual(waits, [5, 5, 10, 20])
        let requests = await wire.sent
        XCTAssertEqual(requests.count, 6)
        XCTAssertEqual(requests[0].url?.absoluteString, "https://github.com/login/device/code")
        XCTAssertEqual(requests[0].httpMethod, "POST")
        XCTAssertEqual(requests[0].timeoutInterval, 30)
        XCTAssertTrue(Fixtures.body(requests[0]).contains("scope=offline_access"))
        XCTAssertTrue(Fixtures.body(requests[1]).contains("device_code=x%2By%26z"))
        XCTAssertEqual(requests[1].url?.absoluteString, "https://github.com/login/oauth/access_token")
        XCTAssertEqual(requests[4].url?.absoluteString, "https://api.github.com/user")
        XCTAssertEqual(requests[5].url, requests[4].url)
        XCTAssertTrue(requests[5].value(forHTTPHeaderField: "Authorization")?.hasPrefix("Bearer ") == true)
        XCTAssertFalse(String(describing: signed).contains("stub-access"))
        XCTAssertFalse(String(reflecting: code).contains("x+y&z"))
    }

    func testExpiredOfflineCodeDoesNotRequestAfterDeadline() async throws {
        let wire = FixtureHTTP([.json(Fixtures.code), .offline, .offline, .offline])
        let clock = FixtureClock()
        let account = GitHubAccount(transport: wire, storage: FixtureStore(), clock: clock)
        let code = try await account.begin()
        do {
            _ = try await account.finish(code)
            XCTFail("Expected expiration")
        } catch GitHubError.expired {}
        let waits = await clock.waits
        XCTAssertEqual(waits, [5, 10, 20, 25])
        let count = await wire.sent.count
        XCTAssertEqual(count, 4)
    }

    func testUntrustedVerificationHostAndRedirectAreRejected() async throws {
        let bad = Fixtures.code.replacingOccurrences(of: "github.com", with: "example.com")
        let wire = FixtureHTTP([.json(bad), .status(302)])
        let account = GitHubAccount(transport: wire, storage: FixtureStore(), clock: FixtureClock())
        do {
            _ = try await account.begin()
            XCTFail("Unexpected verification URL")
        } catch GitHubError.denied {}
        do {
            _ = try await account.begin()
            XCTFail("Unexpected redirect")
        } catch GitHubError.request {}
    }

    func testLegacySessionPersistsDuringReconnectAndClearsOnSignOut() async throws {
        let store = FixtureStore(try Fixtures.legacy())
        let wire = FixtureHTTP([.json(Fixtures.code), .json(#"{"error":"access_denied"}"#)])
        let account = GitHubAccount(transport: wire, storage: store, clock: FixtureClock())
        let legacy = try await account.restore()
        XCTAssertEqual(legacy?.needsReconnect, true)
        let code = try await account.begin()
        do {
            _ = try await account.finish(code)
            XCTFail("Expected denial")
        } catch GitHubError.denied {}
        XCTAssertTrue(try store.read()?.needsReconnect == true)
        try await account.signOut()
        XCTAssertNil(try store.read())
        let active = try await account.currentSession()
        XCTAssertNil(active)
    }

    func testCancellationInvalidatesChallengeAndRetainsPriorLogin() async throws {
        let store = FixtureStore(try Fixtures.legacy())
        let wire = FixtureHTTP([.json(Fixtures.code)])
        let account = GitHubAccount(transport: wire, storage: store, clock: FixtureClock())
        let code = try await account.begin()
        await account.cancelSignIn()
        do {
            _ = try await account.finish(code)
            XCTFail("Expected cancellation")
        } catch is CancellationError {}
        let count = await wire.sent.count
        XCTAssertEqual(count, 1)
        XCTAssertTrue(try store.read()?.needsReconnect == true)
    }

    func testRefreshIsSharedAndPreservesLegacyProvider() async throws {
        let legacy = try Fixtures.legacy(expiring: true)
        let store = FixtureStore(legacy)
        let wire = FixtureHTTP([.json(Fixtures.grant), .json(Fixtures.identity)])
        let account = GitHubAccount(clientID: "app-id", transport: wire, storage: store, clock: FixtureClock())
        _ = try await account.restore()
        async let first = account.currentSession()
        async let second = account.currentSession()
        let pair = try await [first, second]
        XCTAssertTrue(pair.allSatisfy { $0?.needsReconnect == true })
        let requests = await wire.sent
        XCTAssertEqual(requests.count, 2)
        XCTAssertTrue(Fixtures.body(requests[0]).contains("grant_type=refresh_token"))
        XCTAssertFalse(Fixtures.body(requests[0]).contains("client_id=app-id"))
        XCTAssertTrue(try store.read()?.accessToken == "stub-access")
    }

    func testRefreshCannotSwitchAccount() async throws {
        let store = FixtureStore(try Fixtures.legacy(expiring: true))
        let wire = FixtureHTTP([.json(Fixtures.grant), .json(#"{"login":"other","id":43}"#)])
        let account = GitHubAccount(transport: wire, storage: store, clock: FixtureClock())
        _ = try await account.restore()
        do {
            _ = try await account.currentSession()
            XCTFail("Expected identity mismatch")
        } catch GitHubError.denied {}
        XCTAssertEqual(try store.read()?.userID, 42)
    }

    func testRotatedRefreshTokenSurvivesIdentityInterruption() async throws {
        let store = FixtureStore(try Fixtures.legacy(expiring: true))
        let wire = FixtureHTTP([.json(Fixtures.grant), .offline, .json(Fixtures.identity)])
        let account = GitHubAccount(transport: wire, storage: store, clock: FixtureClock())
        let result = try await account.currentSession()
        XCTAssertEqual(result?.userID, 42)
        let paths = await wire.sent.map { $0.url?.path ?? "" }
        XCTAssertEqual(paths, ["/login/oauth/access_token", "/user", "/user"])
        XCTAssertTrue(try store.read()?.refreshToken == "stub-refresh")
    }

    func testRotatedRefreshTokenPersistsAcrossExtendedIdentityOutage() async throws {
        let store = FixtureStore(try Fixtures.legacy(expiring: true))
        let rotated = #"{"access_token":"new-access","refresh_token":"new-refresh","expires_in":3600}"#
        let wire = FixtureHTTP([.json(rotated), .offline, .offline])
        let account = GitHubAccount(transport: wire, storage: store, clock: FixtureClock())
        do {
            _ = try await account.currentSession()
            XCTFail("Expected network error after repeated /user outage")
        } catch GitHubError.network {}
        let saved = try XCTUnwrap(try store.read())
        XCTAssertEqual(saved.accessToken, "new-access")
        XCTAssertEqual(saved.refreshToken, "new-refresh")
        XCTAssertEqual(saved.userID, 42)
        let active = try await account.currentSession()
        XCTAssertEqual(active?.accessToken, "new-access")
        let count = await wire.sent.count
        XCTAssertEqual(count, 3)
    }

    func testRepositoriesRefreshesReactivelyOn401WhenRefreshTokenExists() async throws {
        let json = """
        {"accessToken":"stale-access","refreshToken":"old-refresh","expiresAt":9000000000,
        "userId":42,"login":"sample","provider":"github-app"}
        """
        let store = FixtureStore(try GitHubSession.decode(Data(json.utf8)))
        let rotated = #"{"access_token":"fresh-access","refresh_token":"fresh-refresh","expires_in":3600}"#
        let wire = FixtureHTTP([
            .status(401),
            .json(rotated),
            .json(Fixtures.identity),
            .json(#"{"total_count":1,"installations":[{"id":7}]}"#),
            .json(#"{"total_count":1,"repositories":[\#(Fixtures.repository(1))]}"#)
        ])
        let account = GitHubAccount(transport: wire, storage: store, clock: FixtureClock())
        let repos = try await account.repositories()
        XCTAssertEqual(repos.map(\.id), [1])
        XCTAssertEqual(try store.read()?.accessToken, "fresh-access")
    }

    func testSignOutCancelsInstallationRequestsBeforeNextPage() async throws {
        let store = FixtureStore(try Fixtures.app())
        let wire = FixtureHTTP([
            .json(#"{"total_count":1,"installations":[{"id":7}]}"#),
            .json(#"{"total_count":0,"repositories":[]}"#)
        ])
        let account = GitHubAccount(transport: wire, storage: store, clock: FixtureClock())
        await wire.interrupt { try await account.signOut() }
        do {
            _ = try await account.repositories()
            XCTFail("Expected cancellation")
        } catch is CancellationError {}
        let count = await wire.sent.count
        XCTAssertEqual(count, 1)
        XCTAssertNil(try store.read())
    }
}
