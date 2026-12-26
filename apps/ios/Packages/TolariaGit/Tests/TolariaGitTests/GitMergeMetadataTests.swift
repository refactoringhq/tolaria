#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitMergeMetadataTests: XCTestCase {
    func testTwoValidHeadersCannotPublishDuplicateKeys() async throws {
        let base = "---\nleft: 1\nseparator: preserved\nright: 2\n---\nBody\n"
        try await rejectsDuplicateKeys(in: "Note.md", base: base, replacement: "shared")
    }

    func testTwoValidHeadersCannotPublishAliasedFavorites() async throws {
        let base = "---\nleft: true\nseparator: preserved\nright: false\n---\nBody\n"
        try await rejectsDuplicateKeys(in: "Note.md", base: base, replacement: "favorite", incoming: "_favorite")
    }

    func testTwoValidHeadersCannotPublishCaseOnlyDuplicates() async throws {
        let base = "---\nleft: first\nseparator: preserved\nright: second\n---\nBody\n"
        try await rejectsDuplicateKeys(in: "Note.md", base: base, replacement: "Status", incoming: "status")
    }

    func testSavedViewCannotAcquireDuplicateOrder() async throws {
        let base = "name: Test\nleft: 1\n# separator\nfilters:\n  all: []\n# more space\nright: 2\n"
        try await rejectsDuplicateKeys(in: "views/test.yaml", base: base, replacement: "order")
        try await rejectsDuplicateKeys(in: ".laputa/views/test.yml", base: base, replacement: "order")
    }

    func testConfigurationCannotAcquireDuplicateSettings() async throws {
        let base = "{\n  \"left\": 1,\n  \"preserved\": true,\n  \"right\": 2\n}\n"
        try await rejectsDuplicateKeys(in: "config/settings.json", base: base, replacement: "editor")
    }

    func testValidCustomMetadataAndBodyMergeWithoutNormalization() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let base = "---\ncustom: { nested: [1, true] }\n---\nFirst\n\nMiddle\n\nLast\n"
        try vault.changeRemote(base)
        try await vault.clone()
        let local = base.replacingOccurrences(of: "First", with: "Local")
        try vault.save(local)
        _ = try await vault.commit()
        try vault.changeRemote(base.replacingOccurrences(of: "Last", with: "Remote"))
        let result = try await vault.sync()
        XCTAssertEqual(result, .updated)
        let expected = local.replacingOccurrences(of: "Last", with: "Remote")
        XCTAssertEqual(try Data(contentsOf: vault.root.appending(path: "Note.md")), Data(expected.utf8))
    }

    func testUnchangedAndOneSidedLegacyContentDoesNotBlockOtherChanges() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let legacy = "---\ninvalid: [\n---\n"
        try vault.changeRemote(legacy)
        try await vault.clone()
        try vault.save("Local", at: vault.root.appending(path: "New.md"))
        _ = try await vault.commit()
        try vault.changeRemote(legacy, path: "Incoming.md")
        let result = try await vault.sync()
        XCTAssertEqual(result, .updated)
        XCTAssertEqual(try vault.read("Note.md"), legacy)
        XCTAssertEqual(try vault.read("Incoming.md"), legacy)
    }

    private func rejectsDuplicateKeys(
        in path: String, base: String, replacement: String, incoming: String? = nil
    ) async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        let parent = vault.other.appending(path: path).deletingLastPathComponent()
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
        try vault.changeRemote(base, path: path)
        try await vault.clone()
        let local = base.replacingOccurrences(of: "left", with: replacement)
        let file = vault.root.appending(path: path)
        try vault.save(local, at: file)
        let head = try await vault.commit()
        let changed = base.replacingOccurrences(of: "right", with: incoming ?? replacement)
        try vault.changeRemote(changed, path: path)
        let remote = try vault.run(["rev-parse", "HEAD"], in: vault.origin)
        let index = vault.root.appending(path: ".git/index")
        let baseline = try Data(contentsOf: index)
        do {
            _ = try await vault.sync()
            XCTFail("Published synthesized duplicate metadata")
        } catch GitFailure.unsupportedConflict {}
        XCTAssertEqual(try vault.run(["rev-parse", "HEAD"], in: vault.root), head)
        XCTAssertEqual(try vault.run(["rev-parse", "HEAD"], in: vault.origin), remote)
        XCTAssertEqual(try Data(contentsOf: index), baseline)
        XCTAssertEqual(try Data(contentsOf: file), Data(local.utf8))
        let journal = vault.root.appending(path: ".git/tolaria-checkout.json")
        XCTAssertFalse(FileManager.default.fileExists(atPath: journal.path))
    }
}
#endif
