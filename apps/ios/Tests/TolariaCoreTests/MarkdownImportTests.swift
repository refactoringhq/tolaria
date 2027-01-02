import XCTest
@testable import TolariaCore

final class MarkdownImportTests: XCTestCase {
    func testChoicesAvoidBothExtensionsFoldersAndAlreadyProposedNames() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        try fixture.files.save("PLAN.markdown", "Keep")
        try fixture.files.save("Plan (2).md/Inside.md", "Child")
        let one = try fixture.external("Plan.md", "--- \r\nprivate: hidden\r\n---\r\n# Title\r\nBody")
        let two = try fixture.external("Other/Plan.md", "---\nsecret: value")
        let review = try await fixture.review([one, two])
        XCTAssertEqual(review.items.map(\.filename), ["Plan.md", "Plan.md"])
        XCTAssertEqual(review.items.map(\.path), ["Plan (3).md", "Plan (4).md"])
        XCTAssertTrue(review.items[0].preview.contains("Body"))
        XCTAssertFalse(review.items[0].preview.contains("hidden"))
        XCTAssertTrue(review.items[1].preview.isEmpty)
        let result = try await fixture.submit(review, selecting: [1])
        XCTAssertEqual(result.changedPaths, ["Plan (4).md"])
        XCTAssertFalse(fixture.files.exists("Plan (3).md"))
        XCTAssertEqual(try fixture.files.bytes("Plan (4).md"), try Data(contentsOf: two))
        XCTAssertEqual(try fixture.files.bytes("PLAN.markdown"), Data("Keep".utf8))
    }

    func testRejectsUnselectedOrInvalidInputsWithoutAddingAnything() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        let good = try fixture.external("Good.md", "")
        let bad = try fixture.external("Invalid.md", "")
        try Data([0xC0, 0xAF]).write(to: bad)
        let linked = fixture.files.home.appending(path: "Link.md")
        try FileManager.default.createSymbolicLink(at: linked, withDestinationURL: good)
        let folder = fixture.files.home.appending(path: "Folder.md")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        let invalid = [bad, linked, folder, try fixture.external("binary.md", "\0"),
                       try fixture.external("A.txt", "a"), try fixture.external(".hidden.md", "hidden")]
        for url in invalid {
            do {
                _ = try await fixture.review([good, url])
                XCTFail("Accepted invalid input")
            } catch {}
        }
        let review = try await fixture.review([good])
        for selection: Set<Int> in [[], [0, 999]] {
            do {
                _ = try await fixture.submit(review, selecting: selection)
                XCTFail("Accepted invalid selection")
            } catch {}
        }
        XCTAssertFalse(fixture.files.exists("Good.md"))
    }

    func testFileCountSingleFileAndAggregateLimitsFailClosed() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        let large = String(repeating: "a", count: 2 * 1_024 * 1_024)
        let oversized = try fixture.external("Oversized.md", large + "!")
        let group = try (1...5).map { try fixture.external("Part\($0).md", large) }
        for urls in [[oversized], group, Array(repeating: group[0], count: 101)] {
            do {
                _ = try await fixture.review(urls)
                XCTFail("Accepted an unbounded import")
            } catch MarkdownImport.Failure.tooLarge {}
        }
        XCTAssertFalse(fixture.files.exists("Part1.md"))
    }

    func testChangedSourceAndReusedDestinationRequireReviewBeforeAnyWrite() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        let source = try fixture.external("A.md", "Original")
        let other = try fixture.external("B.md", "Second")
        let review = try await fixture.review([source, other])
        try Data("Changed".utf8).write(to: other)
        do {
            _ = try await fixture.submit(review)
            XCTFail("Accepted different bytes")
        } catch MarkdownImport.Failure.sourceChanged {}
        XCTAssertFalse(fixture.files.exists("A.md"))
        try fixture.files.save("a.MARKDOWN", "Appeared")
        do {
            _ = try await fixture.submit(review, selecting: [0])
            XCTFail("Silently changed an already reviewed filename")
        } catch MarkdownImport.Failure.stale {}
        let refreshed = try await review.refreshed(in: fixture.vault)
        XCTAssertEqual(refreshed.id, review.id)
        XCTAssertEqual(refreshed.items.first?.path, "A (2).md")
        _ = try await fixture.submit(refreshed, selecting: [0])
        XCTAssertEqual(try fixture.files.bytes("A (2).md"), Data("Original".utf8))
    }
}

struct ImportFixture {
    let files: OperationFixture
    let vault: Vault

    init() throws {
        files = try OperationFixture()
        vault = Vault(id: "example", label: "Example", alias: nil, root: files.root, repositoryURL: nil)
    }

    func external(_ name: String, _ contents: String) throws -> URL {
        let file = files.home.appending(path: "Imports/" + name)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(contents.utf8).write(to: file)
        return file
    }

    func review(_ urls: [URL], folder: String = "") async throws -> MarkdownImport {
        try await MarkdownImport.review(urls: urls, in: vault, folder: folder)
    }

    func submit(_ review: MarkdownImport, selecting ids: Set<Int>? = nil) async throws -> VaultChange {
        try await files.operations.importMarkdown(review, selected: ids ?? Set(review.items.map(\.id)))
    }
}
