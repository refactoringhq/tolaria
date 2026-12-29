import XCTest
@testable import TolariaCore

final class RelocationFidelityTests: XCTestCase {
    func testRenameEscapesOnlySingleQuotedValuesAndUndoRestoresOriginalBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let original = "\u{FEFF}---\r\nrelation: '[[A]]'\r\nlinks: ['[[A]]', \"[[A]]\"] # here\r\n---\r\n[[A]]"
        try fixture.save("A.md", "# Hello")
        try fixture.save("B.md", original)
        try await fixture.run(.move(from: "A.md", to: "O'Brien.md"))
        let source = try await fixture.disk.read("B.md")
        let updated = Note(path: "B.md", source: source, modified: .distantPast)
        XCTAssertFalse(updated.invalidFrontmatter)
        XCTAssertEqual(updated.field("relation"), "[[O'Brien]]")
        XCTAssertEqual(updated.body, "[[O'Brien]]")
        XCTAssertTrue(source.contains("['[[O''Brien]]', \"[[O'Brien]]\"] # here"))
        _ = try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("B.md"), Data(original.utf8))
    }

    func testMovingAnApostropheNameTwiceKeepsQuotedRelationshipsAndLiteralNamesDistinct() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let guide = "Types/Project.md"
        let original = linkedSource("Start")
        try fixture.save("Start.md", "# Brief")
        try fixture.save("O''Brien.md", "# Different note")
        try fixture.save(guide, original)
        try fixture.save("Filed/Other.md", "# Other")
        try await fixture.run(.move(from: "Start.md", to: "O'Brien.md"))
        let renamed = linkedSource("O'Brien")
        XCTAssertEqual(try fixture.bytes(guide), Data(renamed.utf8))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home, alias: "Lab")
        _ = try await reopened.perform(.move(from: "O'Brien.md", to: "Filed/D'Arcy.md"),
                                       expecting: fixture.disk.snapshot())
        XCTAssertEqual(try fixture.bytes(guide), Data(linkedSource("Filed/D'Arcy").utf8))
        _ = try await reopened.undo()
        XCTAssertEqual(try fixture.bytes(guide), Data(renamed.utf8))
        _ = try await reopened.undo()
        XCTAssertEqual(try fixture.bytes(guide), Data(original.utf8))
    }

    private func linkedSource(_ path: String) -> String {
        let quoted = path.replacingOccurrences(of: "'", with: "''")
        return "\u{FEFF}---\r\nrelated_to: ['[[\(quoted)#Owner''s desk|Plan]]', '[[O''''Brien]]'] # stay\r\n"
            + "details: 'See [plan](../\(quoted).md#intro) and [brief](../\(quoted).md ''Summary'')'\r\n---\r\n"
            + "[[\(path)]] [[O''Brien]]\r\n"
    }

    func testMovingLiteralDoubleApostropheDoesNotStealEscapedRelationship() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("O'Brien.md", "# Main")
        try fixture.save("O''Brien.md", "# Other")
        let incoming = "---\nrelated_to: ['[[O''Brien]]', '[[O''''Brien]]', \"[[O''Brien]]\"]\n---\n[[O''Brien]]"
        try fixture.save("Index.md", incoming)
        try await fixture.run(.move(from: "O''Brien.md", to: "Other.md"))
        let expected = "---\nrelated_to: ['[[O''Brien]]', '[[Other]]', \"[[Other]]\"]\n---\n[[Other]]"
        XCTAssertEqual(try fixture.bytes("Index.md"), Data(expected.utf8))
    }

    func testAnchorAndTagBeforeQuotedTargetDoNotChangeItsMeaning() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("O'Brien.md", "# Main")
        try fixture.save("O''Brien.md", "# Other")
        let content = """
        ---
        project: &ref '[[O''Brien]]'
        owner: !!str '[[O''Brien]]'
        other: &alias !!str # team's note
          '[[O''Brien]]'
        ---
        """
        try fixture.save("Index.md", content)
        try await fixture.run(.move(from: "O''Brien.md", to: "Other.md"))
        XCTAssertEqual(try fixture.bytes("Index.md"), Data(content.utf8))
        try await fixture.run(.move(from: "O'Brien.md", to: "Main.md"))
        let expected = content.replacingOccurrences(of: "O''Brien", with: "Main")
        XCTAssertEqual(try fixture.bytes("Index.md"), Data(expected.utf8))
    }

    func testMovingRelativeLinksKeepsOmittedExtensionsOnlyWhenTheyStillResolve() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Guide.md", "# Guide")
        try fixture.save("Filed/Index.md", "# Filed")
        let source = "[[./Guide#Start|Read]] [[./Guide.md]]"
        try fixture.save("Review.md", source)
        try await fixture.run(.move(from: "Review.md", to: "Filed/Review.md"))
        let relative = "[[../Guide#Start|Read]] [[../Guide.md]]"
        XCTAssertEqual(try fixture.bytes("Filed/Review.md"), Data(relative.utf8))
        try await fixture.run(.move(from: "Guide.md", to: "Guide.v2.md"))
        let explicit = "[[../Guide.v2.md#Start|Read]] [[../Guide.v2.md]]"
        XCTAssertEqual(try fixture.bytes("Filed/Review.md"), Data(explicit.utf8))
    }

    func testMovingAnUnrelatedTitleLeavesUnresolvedRelativeLinkAlone() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Notes.md", "# Missing")
        try fixture.save("Review.md", "[[./Missing]]")
        try await fixture.run(.move(from: "Notes.md", to: "Archive.md"))
        XCTAssertEqual(try fixture.bytes("Review.md"), Data("[[./Missing]]".utf8))
    }

    func testRelativeLinksEscapeFilenameDelimitersAndRetainTheOriginalSuffix() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Guide.md", "# Brief")
        try fixture.save("Plan.md", "# Different note")
        try fixture.save("Plan B.md", "# Another note")
        let suffix = "?view=compact#Start|Read"
        try fixture.save("Index.md", "[[./Guide\(suffix)]]")
        var old = "Guide.md"
        for (file, encoded) in [("Plan#2.md", "Plan%232"), ("Plan%20B.md", "Plan%2520B"), ("A]B.md", "A%5DB")] {
            try await fixture.run(.move(from: old, to: file))
            let expected = "[[./\(encoded)\(suffix)]]"
            XCTAssertEqual(try fixture.bytes("Index.md"), Data(expected.utf8))
            let paths = "./\(encoded)?view=compact#Start".relativeNotePaths(from: "Index.md")
            XCTAssertEqual(paths?.first, file)
            old = file
        }
    }

    func testQuestionMarkInAnOrdinaryTitleIsNotAQuery() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Guide.md", "# Brief")
        try fixture.save("Question.md", "# Guide?")
        try fixture.save("Index.md", "[[Guide?]] [[./Guide?view=full]]")
        try await fixture.run(.move(from: "Guide.md", to: "Other.md"))
        let expected = "[[Guide?]] [[./Other?view=full]]"
        XCTAssertEqual(try fixture.bytes("Index.md"), Data(expected.utf8))
    }

    func testImagesResolveAfterAMoveToADeeperFolder() {
        let assets = ["Images/A B.png"]
        let result = AssetReference.resolve("../../Images/A%20B.png", from: "Work/May/A.md", assets: assets)
        XCTAssertEqual(result?.path, assets.first)
        for target in ["../../../Images/A%20B.png", "%2e%2e/%2e%2e/Images/A%20B.png", "../.git/secret"] {
            XCTAssertNil(AssetReference.resolve(target, from: "Work/May/A.md", assets: assets))
        }
    }

    func testPreferTheRelativeFileWhenARootCopyAlsoExists() {
        let assets = ["Images/photo.png", "Plans/Images/photo.png"]
        let result = AssetReference.resolve("Images/photo.png", from: "Plans/Today.md", assets: assets)
        XCTAssertEqual(result?.path, assets.last)
    }
}
