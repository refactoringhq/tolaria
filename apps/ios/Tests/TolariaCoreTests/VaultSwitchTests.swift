import XCTest
@testable import TolariaCore

@MainActor
final class VaultSwitchTests: XCTestCase {
    private struct Pair {
        let store: VaultStore
        let prior: Vault
        let target: Vault

        init(_ test: XCTestCase) async throws {
            let fixture = try VaultStorageFixture(test)
            try fixture.seed()
            store = fixture.store
            let first = try await store.start()
            target = try XCTUnwrap(first.active)
            let current = try await store.create(name: "Current")
            prior = try XCTUnwrap(current.active)
        }

        func link(_ path: String) throws -> NoteLink {
            try XCTUnwrap(NoteLink(vault: target.linkBase, path: path))
        }

        func assertActive(_ vault: Vault) async throws {
            let persisted = try await store.start()
            XCTAssertEqual(persisted.active, vault)
        }
    }

    func testMissingTargetFailsBeforeChangingSelectionOrDiscardingDraft() async throws {
        let pair = try await Pair(self)
        for path in ["Notes/Absent.md", "Home.md", "Media/missing.png", "Notes"] {
            do {
                _ = try await pair.store.prepareSwitch(to: pair.target, replacing: pair.prior, link: pair.link(path))
                XCTFail("Missing item should not open")
            } catch {
                XCTAssertEqual(error as? VaultLinkError, .missingFile)
            }
            try await pair.assertActive(pair.prior)
        }
    }

    func testTargetRemovedAfterPreparationCannotPublishOrDiscard() async throws {
        let pair = try await Pair(self)
        let link = try pair.link("Media/icon.png")
        let staged = try await pair.store.prepareSwitch(to: pair.target, replacing: pair.prior, link: link)
        try await pair.assertActive(pair.prior)
        try FileManager.default.removeItem(at: pair.target.root.appendingPathComponent(link.path))
        do {
            _ = try await pair.store.select(staged) { XCTFail("Must preserve the draft") }
            XCTFail("A stale target should not open")
        } catch {
            XCTAssertEqual(error as? VaultLinkError, .missingFile)
        }
        try await pair.assertActive(pair.prior)
    }

    func testTargetChangedDuringIndexingCannotReplaceTheCurrentEditor() async throws {
        let pair = try await Pair(self)
        let link = try pair.link("Notes/Home.md")
        let staged = try await pair.store.prepareSwitch(to: pair.target, replacing: pair.prior, link: link)
        let item = pair.target.root.appendingPathComponent(link.path)
        let external = Data("# External".utf8)
        try external.write(to: item)
        do {
            _ = try await pair.store.select(staged) { XCTFail("Must preserve the draft") }
            XCTFail("A changed target should not be opened from a stale snapshot")
        } catch {
            XCTAssertEqual(error as? VaultLinkError, .missingFile)
        }
        try await pair.assertActive(pair.prior)
        XCTAssertEqual(try Data(contentsOf: item), external)
    }

    func testFailedCleanupRollsBackAndSuccessfulSwitchInstallsThePreparedSnapshot() async throws {
        let pair = try await Pair(self)
        let link = try pair.link("Notes/Home.md")
        let staged = try await pair.store.prepareSwitch(to: pair.target, replacing: pair.prior, link: link)
        XCTAssertTrue(staged.opening.snapshot.files.contains { $0.path == link.path })
        try await pair.assertActive(pair.prior)
        do {
            _ = try await pair.store.select(staged) { throw CancellationError() }
            XCTFail("A cancelled switch should not open")
        } catch is CancellationError {}
        try await pair.assertActive(pair.prior)
        var cleaned = false
        let selected = try await pair.store.select(staged) { cleaned = true }
        XCTAssertTrue(cleaned)
        XCTAssertEqual(selected.active, pair.target)
        try await pair.assertActive(pair.target)
    }

    func testManualSwitchCannotDiscardDraftIfPreparedVaultDisappears() async throws {
        let pair = try await Pair(self)
        let staged = try await pair.store.prepareSwitch(to: pair.target, replacing: pair.prior)
        try FileManager.default.moveItem(at: pair.target.root, to: pair.target.root.appendingPathExtension("moved"))
        do {
            _ = try await pair.store.select(staged) { XCTFail("Must preserve the draft") }
            XCTFail("A missing vault should not become active")
        } catch {}
        try await pair.assertActive(pair.prior)
    }

    func testFailedManualPreparationPreservesSelectionAndNewerChoiceWins() async throws {
        let pair = try await Pair(self)
        let staged = try await pair.store.prepareSwitch(to: pair.target, replacing: pair.prior)
        let newer = try await pair.store.create(name: "Newer")
        let current = try XCTUnwrap(newer.active)
        do {
            _ = try await pair.store.select(staged) { XCTFail("Must preserve the newer selection") }
            XCTFail("A stale switch should not succeed")
        } catch {}
        try await pair.assertActive(current)
        try Data([0xff]).write(to: pair.target.root.appendingPathComponent("bad.md"))
        do {
            _ = try await pair.store.prepareSwitch(to: pair.target, replacing: current)
            XCTFail("A malformed vault should not open")
        } catch {}
        try await pair.assertActive(current)
    }
}
