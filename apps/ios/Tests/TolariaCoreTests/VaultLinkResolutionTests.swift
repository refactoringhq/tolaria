import XCTest
@testable import TolariaCore

final class VaultLinkResolutionTests: XCTestCase {
    let source = "Projects/Plan.md"
    let root = "attachments/Plan #1.png"
    let nested = "Projects/attachments/Plan #1.png"
    let encoded = "attachments/Plan%20%231.png"

    func testRenamingNoteOrPicturePreservesExplicitSiblingLink() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let text = "![Logo](./Logo.png)"
        try fixture.save(source, text)
        try fixture.save("Projects/Logo.png", Data([1]))
        try fixture.save("Logo.png", Data([2]))
        let renamed = "Projects/New.md"
        try await fixture.run(.move(from: source, to: renamed))
        XCTAssertEqual(try fixture.bytes(renamed), Data(text.utf8))
        try await fixture.run(.move(from: "Projects/Logo.png", to: "Projects/View.png"))
        XCTAssertEqual(try fixture.bytes(renamed), Data("![Logo](./View.png)".utf8))
    }

    func testRenamingRootAttachmentKeepsPortablePath() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(source, "![Logo](attachments/Logo.png)")
        try fixture.save("attachments/Logo.png", Data([1]))
        try await fixture.run(.move(from: "attachments/Logo.png", to: "attachments/My Logo.png"))
        XCTAssertEqual(try fixture.bytes(source), Data("![Logo](attachments/My%20Logo.png)".utf8))
    }

    func testPortableAttachmentsAndExplicitRelativeLinksReferToDifferentFiles() {
        let files = [nested, root]
        XCTAssertEqual(AssetReference.resolve(encoded, from: source, assets: files)?.path, root)
        XCTAssertEqual(AssetReference.resolve("./" + encoded, from: source, assets: files)?.path, nested)
        XCTAssertNil(AssetReference.resolve("./" + encoded, from: source, assets: [root]))
        XCTAssertEqual(AssetReference.resolve(encoded, from: source, assets: [nested])?.path, nested)
        let image = ReadingImage(alt: "Example", target: encoded, link: nil)
        XCTAssertEqual(image.resolve(from: source, assets: files)?.path, root)
    }

    func testOpenEncodedRelativeNotesFromTheVisibleDocument() {
        let local = Note(path: "Projects/My Notes.markdown", source: "# Inside", modified: .distantPast)
        let root = Note(path: "My Notes.markdown", source: "# Root", modified: .distantPast)
        let links = NeighborhoodLinks(library: Library(notes: [local, root]), workspaceAlias: nil)
        XCTAssertEqual(links.resolveDocument("./My%20Notes.markdown#Intro", from: source)?.path, local.path)
        XCTAssertEqual(links.resolveDocument("../My%20Notes.markdown", from: source)?.path, root.path)
        XCTAssertEqual(links.resolveDocument("Root", from: source)?.path, root.path)
        XCTAssertNil(links.resolveDocument("../../My%20Notes.markdown", from: source))
        XCTAssertNil(links.resolveDocument("%2e%2e/My%20Notes.markdown", from: source))
    }

    func testTitleAndFragmentSurviveARelocationWithoutReencodingTheRest() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let text = """
        ![A](plot.png "caption")
        ![B](<plot.png#Part> 'other')
        ![](<plot.png> "café")
        [Remote](//cdn/plot.png)
        """
        try fixture.save("A.md", text)
        try fixture.save("plot.png", Data([3]))
        try fixture.save("cdn/plot.png", Data([4]))
        try await fixture.run(.move(from: "plot.png", to: "graph.png"))
        let expected = text.replacingOccurrences(of: "plot.png", with: "graph.png")
            .replacingOccurrences(of: "//cdn/graph.png", with: "//cdn/plot.png")
        XCTAssertEqual(try fixture.bytes("A.md"), Data(expected.utf8))
        try await fixture.run(.move(from: "cdn/plot.png", to: "cdn/new.png"))
        XCTAssertEqual(try fixture.bytes("A.md"), Data(expected.utf8))
    }

    func testBothReadingAndCopyingPreserveTheIntendedTarget() {
        let line = "[[Notes/A.markdown|Guide]] [Local](Notes/A.markdown) [[../A.md]]"
        let parts = ReadingInline.parse(line)
        XCTAssertEqual(parts.compactMap(\.navigationTarget), ["[[Notes/A.markdown]]", "Notes/A.markdown", "../A.md"])
        XCTAssertEqual(parts.compactMap(\.destination), ["Notes/A.markdown", "Notes/A.markdown", "../A.md"])
    }

    func testWikilinkUsesVaultIdentityAndMarkdownUsesTheCurrentFolder() throws {
        let root = Note(path: "Plan.md", source: "# Original", modified: .distantPast)
        let local = Note(path: "Projects/Plan.md", source: "# Local", modified: .distantPast)
        let links = NeighborhoodLinks(library: Library(notes: [root, local]), workspaceAlias: nil)
        let origin = "Projects/Overview.md"
        XCTAssertEqual(links.resolveDocument("Plan.md", from: origin)?.path, local.path)
        XCTAssertEqual(links.resolveDocument("[[Plan.md]]", from: origin)?.path, root.path)
        XCTAssertEqual(links.resolveDocument("./Plan.md", from: origin)?.path, local.path)
    }

    func testMovingTheSourceRebasesExplicitRelativeWikiLinks() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let text = "[[./Other.md#Chapter|Read]]\n[[./plot.png]]"
        try fixture.save(source, text)
        try fixture.save("Projects/Other.md", "# Other")
        try fixture.save("Projects/plot.png", Data([3]))
        try fixture.save("Archive/sample.md", "# Archive")
        try await fixture.run(.move(from: source, to: "Archive/Plan.md"))
        let revised = "[[../Projects/Other.md#Chapter|Read]]\n[[../Projects/plot.png]]"
        XCTAssertEqual(try fixture.bytes("Archive/Plan.md"), Data(revised.utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(source), Data(text.utf8))
    }

    func testMovingTheRootAttachmentRewritesOnlyPortableReferencesAndUndoIsExact() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let text = "![Root](\(encoded)#page=2)\r\n![Local](./\(encoded))\r\n"
        try fixture.save(source, text)
        try fixture.save(root, Data([1]))
        try fixture.save(nested, Data([2]))
        try fixture.save("Media/Keep.txt", "")
        try await fixture.run(.move(from: root, to: "Media/Plan #1.png"))
        let expected = "![Root](../Media/Plan%20%231.png#page=2)\r\n![Local](./\(encoded))\r\n"
        XCTAssertEqual(try fixture.bytes(source), Data(expected.utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(source), Data(text.utf8))
        XCTAssertEqual(try fixture.bytes(root), Data([1]))
        XCTAssertEqual(try fixture.bytes(nested), Data([2]))
    }

    func testMovingANestedAttachmentKeepsAnExplicitLocalSpelling() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let text = "![Root](\(encoded))\n![Local](./\(encoded))"
        try fixture.save(source, text)
        try fixture.save(root, Data([1]))
        try fixture.save(nested, Data([2]))
        try fixture.save("attachments/new.png", Data([3]))
        try await fixture.run(.move(from: nested, to: "Projects/attachments/new.png"))
        let expected = "![Root](\(encoded))\n![Local](./attachments/new.png)"
        XCTAssertEqual(try fixture.bytes(source), Data(expected.utf8))
    }
}
