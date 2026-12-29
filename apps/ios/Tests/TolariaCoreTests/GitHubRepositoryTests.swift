import Foundation
import Security
import XCTest
@testable import TolariaCore

final class GitHubRepositoryTests: XCTestCase {
    func testConfigureRepositoriesOpensTheTolariaAppInstallation() {
        XCTAssertEqual(
            GitHubAccount.installationSettings?.absoluteString,
            "https://github.com/apps/tolaria-md/installations/new"
        )
    }

    func testPickerSearchIncludesLaterPagesWithoutReloadingInstallations() async throws {
        let first = (1...100).map(Fixtures.repository).joined(separator: ",")
        let wire = FixtureHTTP([
            .json(#"{"total_count":1,"installations":[{"id":7}]}"#),
            .json(#"{"total_count":101,"repositories":[\#(first)]}"#),
            .json(#"{"total_count":101,"repositories":[\#(Fixtures.repository(101))]}"#)
        ])
        let account = GitHubAccount(transport: wire, storage: FixtureStore(try Fixtures.app()), clock: FixtureClock())
        let result = try await account.repositories()
        XCTAssertEqual(result.filter { $0.matches("Org 101") }.map(\.id), [101])
        let requests = await wire.sent.count
        XCTAssertEqual(requests, 3)
    }

    func testLegacyPickerLoadsUntilLastPageAndDeduplicates() async throws {
        let first = (1...100).map(Fixtures.repository).joined(separator: ",")
        let wire = FixtureHTTP([.json("[\(first)]"), .json("[\(Fixtures.repository(1)),\(Fixtures.repository(101))]")])
        let store = FixtureStore(try Fixtures.legacy())
        let account = GitHubAccount(transport: wire, storage: store, clock: FixtureClock())
        let result = try await account.repositories()
        XCTAssertEqual(result.map(\.id), Array(1...101))
        let pages = await wire.sent.compactMap { $0.url?.query }
        XCTAssertEqual(pages, ["sort=updated&per_page=100&page=1", "sort=updated&per_page=100&page=2"])
    }

    func testAppInstallationsArePagedAndDeduplicatedAcrossOwners() async throws {
        let page = (1...100).map(Fixtures.repository).joined(separator: ",")
        let wire = FixtureHTTP([
            .json(#"{"total_count":2,"installations":[{"id":7}]}"#),
            .json(#"{"total_count":2,"installations":[{"id":9}]}"#),
            .json(#"{"total_count":101,"repositories":[\#(page)]}"#),
            .json(#"{"total_count":101,"repositories":[\#(Fixtures.repository(101))]}"#),
            .json(#"{"total_count":2,"repositories":[\#(Fixtures.repository(1)),\#(Fixtures.repository(102))]}"#)
        ])
        let account = GitHubAccount(transport: wire, storage: FixtureStore(try Fixtures.app()), clock: FixtureClock())
        _ = try await account.restore()
        let repos = try await account.repositories(page: 2)
        XCTAssertEqual(repos.map(\.id), [101, 102])
        let first = try XCTUnwrap(repos.first)
        XCTAssertTrue(first.isPrivate)
        XCTAssertTrue(first.matches("NOTE-1 org"))
        XCTAssertFalse(first.matches("unknown"))
        XCTAssertEqual(first.cloneURL.absoluteString, "https://github.com/org/note-101.git")
        let paths = await wire.sent.compactMap { $0.url?.absoluteString }
        XCTAssertEqual(paths, [
            "https://api.github.com/user/installations?per_page=100&page=1",
            "https://api.github.com/user/installations?per_page=100&page=2",
            "https://api.github.com/user/installations/7/repositories?per_page=100&page=1",
            "https://api.github.com/user/installations/7/repositories?per_page=100&page=2",
            "https://api.github.com/user/installations/9/repositories?per_page=100&page=1"
        ])
    }

    func testEmptyInstallationListNeverFallsBackToOAuth() async throws {
        let wire = FixtureHTTP([.json(#"{"total_count":0,"installations":[]}"#)])
        let account = GitHubAccount(transport: wire, storage: FixtureStore(try Fixtures.app()), clock: FixtureClock())
        _ = try await account.restore()
        let result = try await account.repositories()
        XCTAssertTrue(result.isEmpty)
        let count = await wire.sent.count
        XCTAssertEqual(count, 1)
    }

    func testLegacyProviderUsesOnlyLegacyList() async throws {
        let wire = FixtureHTTP([.json("[]"), .status(401)])
        let store = FixtureStore(try Fixtures.legacy())
        let account = GitHubAccount(transport: wire, storage: store, clock: FixtureClock())
        _ = try await account.restore()
        _ = try await account.repositories()
        let url = await wire.sent.first?.url?.absoluteString
        XCTAssertEqual(url, "https://api.github.com/user/repos?sort=updated&per_page=100&page=1")
        do {
            _ = try await account.repositories()
            XCTFail("Expected revoked session")
        } catch GitHubError.expired {}
    }

    func testIncompletePaginationIsNotAnInfiniteRetry() async throws {
        let wire = FixtureHTTP([.json(#"{"total_count":12,"installations":[]}"#)])
        let catalog = GitHubRepositories(api: GitHubAPI(transport: wire))
        do {
            _ = try await catalog.list(for: Fixtures.app(), page: 1)
            XCTFail("Expected invalid response")
        } catch GitHubError.request {}
        let count = await wire.sent.count
        XCTAssertEqual(count, 1)
    }

    func testInaccessibleInstallationIsSkippedWhenOtherInstallationsSucceed() async throws {
        let wire = FixtureHTTP([
            .json(#"{"total_count":2,"installations":[{"id":7},{"id":9}]}"#),
            .status(403),
            .json(#"{"total_count":1,"repositories":[\#(Fixtures.repository(9))]}"#)
        ])
        let account = GitHubAccount(transport: wire, storage: FixtureStore(try Fixtures.app()), clock: FixtureClock())
        let repos = try await account.repositories()
        XCTAssertEqual(repos.map(\.id), [9])
    }

    func testServerOutageOnOneInstallationStillFailsTheListing() async throws {
        let wire = FixtureHTTP([
            .json(#"{"total_count":2,"installations":[{"id":7},{"id":9}]}"#),
            .status(503),
            .json(#"{"total_count":1,"repositories":[\#(Fixtures.repository(9))]}"#)
        ])
        let account = GitHubAccount(transport: wire, storage: FixtureStore(try Fixtures.app()), clock: FixtureClock())
        do {
            _ = try await account.repositories()
            XCTFail("Expected 503 outage to fail instead of returning truncated repositories")
        } catch GitHubError.request {}
    }

    func testOvercountedTotalOnLaterRepositoryPageReturnsFetchedItems() async throws {
        let wire = FixtureHTTP([
            .json(#"{"total_count":1,"installations":[{"id":7}]}"#),
            .json(#"{"total_count":3,"repositories":[\#(Fixtures.repository(1))]}"#),
            .json(#"{"total_count":3,"repositories":[]}"#)
        ])
        let account = GitHubAccount(transport: wire, storage: FixtureStore(try Fixtures.app()), clock: FixtureClock())
        let repos = try await account.repositories()
        XCTAssertEqual(repos.map(\.id), [1])
    }

    func testOnlyPlainGitHubHTTPSCloneURLsAreAccepted() throws {
        let url = try GitHubRepository.normalizedURL("https://github.com/owner/project/")
        XCTAssertEqual(url.absoluteString, "https://github.com/owner/project.git")
        let invalid = [
            "http://github.com/owner/project", "https://example.test/owner/project",
            "https://name@github.com/owner/project", "https://github.com/owner/project#main",
            "https://github.com/owner/project?x=1", "https://github.com/a/../project",
            "https://github.com/owner/project/subpath", "https://github.com:443/owner/project"
        ]
        for value in invalid { XCTAssertThrowsError(try GitHubRepository.normalizedURL(value)) }
    }

    func testStoredSessionRejectsMalformedIdentityOrHeaders() throws {
        let inputs = [
            #"{"accessToken":"bad\r\n","userId":42,"login":"ok"}"#,
            #"{"accessToken":"stub","userId":-1,"login":"ok"}"#,
            #"{"accessToken":"stub","userId":42,"login":""}"#,
            #"{"accessToken":"stub","userId":42,"login":"ok","provider":"other"}"#
        ]
        for text in inputs { XCTAssertThrowsError(try GitHubSession.decode(Data(text.utf8))) }
        let session = try Fixtures.app()
        let reloaded = try GitHubSession.decode(JSONEncoder().encode(session))
        XCTAssertEqual(reloaded.userID, 42)
        XCTAssertFalse(reloaded.needsReconnect)
    }

    func testKeychainShapeMatchesExpoSecureStoreWithoutTouchingKeychain() {
        let item = GitHubKeychain.attributes
        XCTAssertEqual(item[kSecAttrService as String] as? String, "app:no-auth")
        XCTAssertEqual(item[kSecAttrAccount as String] as? Data, Data("tolaria.github.session.v1".utf8))
        let expected = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String
        XCTAssertEqual(item[kSecAttrAccessible as String] as? String, expected)
        XCTAssertNil(item[kSecAttrAccessGroup as String])
    }
}
