import XCTest
@testable import TolariaCore

final class RegisteredCheckoutTests: XCTestCase {
    let remote = "https://github.com/Team/Sample.git"

    func testReopeningMatchesCaseAndLegacyURLsWithoutGitSuffix() throws {
        let home = try VaultStorageFixture(self).home
        let vault = try checkout("vault-old", in: home, remote: "https://github.com/team/sample/")
        try FileManager.default.createDirectory(at: vault.root.appending(path: ".git"),
                                                withIntermediateDirectories: true)
        XCTAssertEqual(try locate(remote, vaults: [vault]), vault)
        XCTAssertNil(try locate("https://github.com/elsewhere/sample.git", vaults: [vault]))
        XCTAssertThrowsError(try locate("https://unexpected.example/team/sample.git", vaults: [vault]))
    }

    func testDuplicateRegistrationsPreferActiveThenExactOverOtherCaseVariants() throws {
        let home = try VaultStorageFixture(self).home
        let first = try checkout("vault-first", in: home, remote: remote.lowercased())
        let exact = try checkout("vault-exact", in: home, remote: remote)
        let active = try checkout("vault-active", in: home, remote: "https://github.com/Team/Sample")
        let vaults = [first, exact, active]
        for vault in vaults {
            try FileManager.default.createDirectory(at: vault.root.appending(path: ".git"),
                                                    withIntermediateDirectories: true)
        }
        let url = try GitHubRepository.normalizedURL(remote)
        XCTAssertEqual(try RegisteredCheckout.find(url, in: vaults), exact)
        XCTAssertEqual(try RegisteredCheckout.find(url, in: vaults, active: active), active)
    }

    func testMissingRegisteredRootAllowsDownloadOrAnExistingSecondCopy() throws {
        let home = try VaultStorageFixture(self).home
        let moved = try checkout("vault-missing", in: home, remote: remote)
        let valid = try checkout("vault-valid", in: home, remote: remote)
        XCTAssertNil(try locate(remote, vaults: [moved]))
        try FileManager.default.createDirectory(at: valid.root.appending(path: ".git"),
                                                withIntermediateDirectories: true)
        XCTAssertEqual(try locate(remote, vaults: [moved, valid]), valid)
    }

    func testMissingOrRedirectedMetadataDoesNotPermitOverwriteOfExistingWork() throws {
        let home = try VaultStorageFixture(self).home
        let vault = try checkout("vault-damaged", in: home, remote: remote)
        try FileManager.default.createDirectory(at: vault.root, withIntermediateDirectories: true)
        let note = vault.root.appending(path: "notes.md")
        try Data("Offline text".utf8).write(to: note)
        XCTAssertThrowsError(try locate(remote, vaults: [vault]))
        try FileManager.default.createSymbolicLink(at: vault.root.appending(path: ".git"), withDestinationURL: home)
        XCTAssertThrowsError(try locate(remote, vaults: [vault]))
        XCTAssertEqual(try String(contentsOf: note, encoding: .utf8), "Offline text")
    }

    private func checkout(_ id: String, in home: URL, remote: String) throws -> Vault {
        try VaultRecord(id: id, label: "Sample", repositoryUrl: remote).resolve(home: home, git: true)
    }

    private func locate(_ value: String, vaults: [Vault]) throws -> Vault? {
        let incoming = try GitHubRepository.normalizedURL(value)
        return try RegisteredCheckout.find(incoming, in: vaults)
    }
}
