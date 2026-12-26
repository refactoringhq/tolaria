import XCTest
@testable import TolariaCore

final class VaultLinksTests: XCTestCase {
    func testCopiedSlugsMatchMobileStableIdsAcrossAliasesAndSandboxRelocation() throws {
        let first = vault("one", "Personal Vault", alias: "laputa")
        let second = vault("two", "Other Vault", alias: "laputa")
        let links = VaultLinks([first, second])
        XCTAssertEqual(links.slug(for: first), "laputa-fnfegf")
        XCTAssertEqual(links.slug(for: second), "laputa-gra621")
        XCTAssertEqual(try links.resolve("laputa-gra621"), second)
        XCTAssertEqual(try links.resolve("personal-vault"), first)
        XCTAssertThrowsError(try links.resolve("laputa")) {
            XCTAssertEqual($0 as? VaultLinkError, .ambiguousVault)
        }
        let relocated = vault("two", "Other Vault", alias: "laputa", container: "new")
        let swapped = VaultLinks([relocated, first])
        XCTAssertEqual(try swapped.resolve("laputa-gra621"), relocated)
        XCTAssertEqual(swapped.slug(for: first), "laputa-fnfegf")
    }

    func testEditedAliasSeparatesVaultsWithTheSameLabel() throws {
        let custom = vault("one", "Work", alias: "office")
        let unchanged = vault("two", "Work")
        let links = VaultLinks([custom, unchanged])
        XCTAssertEqual(try links.resolve("office"), custom)
        XCTAssertEqual(try links.resolve("work"), unchanged)
    }

    func testNonAsciiLabelsAndFallbackUseMobileRulesInsteadOfSearchFolding() throws {
        let accented = vault("one", "Café Après")
        let nonLatin = vault("two", "日本")
        let links = VaultLinks([accented, nonLatin])
        XCTAssertEqual(links.slug(for: accented), "caf-apr-s")
        XCTAssertEqual(links.slug(for: nonLatin), "workspace")
        XCTAssertEqual(try links.resolve("workspace"), nonLatin)
        XCTAssertThrowsError(try links.resolve("absent")) {
            XCTAssertEqual($0 as? VaultLinkError, .unknownVault)
        }
    }

    func testDuplicateLabelsRoundTripExactPathsAndNeverPickAnArbitraryVault() throws {
        let first = vault("one", "Work Vault")
        let second = vault("two", "Work-vault")
        let links = VaultLinks([first, second])
        let target = try XCTUnwrap(NoteLink(vault: links.slug(for: second), path: "Docs/日本 #50%.pdf")?.url)
        let parsed = try XCTUnwrap(NoteLink(url: target))
        XCTAssertEqual(try links.resolve(parsed.vault), second)
        XCTAssertEqual(parsed.path, "Docs/日本 #50%.pdf")
        let collision = vault("three", "Work-Vault-gra621")
        let ambiguous = VaultLinks([first, second, collision])
        XCTAssertThrowsError(try ambiguous.resolve(parsed.vault)) {
            XCTAssertEqual($0 as? VaultLinkError, .ambiguousVault)
        }
    }

    private func vault(_ id: String, _ label: String, alias: String? = nil, container: String = "first") -> Vault {
        let root = URL(fileURLWithPath: "/" + container + "/" + id)
        return Vault(id: id, label: label, alias: alias, root: root, repositoryURL: nil)
    }
}
