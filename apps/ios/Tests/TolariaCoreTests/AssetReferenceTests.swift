import XCTest
@testable import TolariaCore

final class AssetReferenceTests: XCTestCase {
    let inventory = ["Reports/Picture 1.png", "attachments/Plan #1.PDF", "Workspace/Guide.txt", "Diagram.svg"]

    func testResolveOnlyCataloguedPathsInTheActiveVault() {
        let titled = #"<Reports/Picture 1.png> "A picture""#
        XCTAssertEqual(AssetReference.resolve(titled, from: nil, assets: inventory)?.path, inventory[0])
        let photo = AssetReference.resolve("<Picture%201.png>", from: "Reports/Draft.md", assets: inventory)
        XCTAssertEqual(photo?.path, inventory[0])
        XCTAssertEqual(photo?.kind, .image)
        let pdf = AssetReference.resolve("attachments/Plan%20%231.PDF#page=2", from: nil, assets: inventory)
        XCTAssertEqual(pdf?.kind, .pdf)
        XCTAssertEqual(pdf?.path, inventory[1])
        XCTAssertNil(AssetReference.resolve("absent.pdf", from: nil, assets: inventory))
        XCTAssertNil(AssetReference.resolve("Plan%20%231.PDF", from: nil, assets: inventory))
        XCTAssertNil(AssetReference.resolve("Picture%201.png", from: "Reports/Draft.md", assets: []))
    }

    func testRejectTraversalAbsolutePathsHiddenMetadataAndRemoteInputs() {
        let cases = [
            "../a.png", "A/../b", "/tmp/file.png", "x//file", "x/.git/config", ".laputa/secret.yml",
            "x/%2e%2e/y", "x/%252E%252E/y", "x\\..\\z", "x\u{0}z", "file:///tmp/x", "data:text/html,test",
            "https://example.invalid/x.png", "//example.invalid/x.png", "mailto:test", "notes/real.md"
        ]
        for path in cases {
            XCTAssertNil(AssetReference(path), path)
            XCTAssertNil(AssetReference.resolve(path, from: "note.md", assets: [path]), path)
        }
    }

    func testLiteralEditorPreservesLineConventionBOMAndSmartPunctuationInputs() {
        let original = "\u{FEFF}---\r\nkey: yes\r\n---\r\n# literal"
        let format = LiteralFileFormat(original)
        XCTAssertEqual(format.text, "---\nkey: yes\n---\n# literal")
        XCTAssertEqual(format.source(format.text), original)
        let edited = format.text + "\n-- \"new\""
        XCTAssertEqual(format.source(edited), original + "\r\n-- \"new\"")
        let mixed = LiteralFileFormat("A\r\nB\nC")
        XCTAssertEqual(mixed.source(mixed.text), "A\r\nB\nC")
    }

    func testPlainTextPreservesBOMCRLFAndMarkdownLikeContent() throws {
        let original = "\u{FEFF}---\r\nkey: yes\r\n---\r\n# literal"
        let file = try XCTUnwrap(AssetReference("Files/File.TXT"))
        var draft = try XCTUnwrap(file.draft(data: Data(original.utf8)))
        XCTAssertNil(draft.prepare())
        draft.text += "\r\n- [ ] **literal**"
        let write = try XCTUnwrap(draft.prepare())
        XCTAssertEqual(Data(write.expected.utf8), Data(original.utf8))
        XCTAssertEqual(Data(write.content.utf8), Data((original + "\r\n- [ ] **literal**").utf8))
        XCTAssertNil(file.draft(data: Data([255, 254, 1])))
        XCTAssertNil(file.draft(data: Data([0, 0, 0])))
        XCTAssertEqual(file.draft(data: Data())?.text, "")
    }

    func testBinaryImagesPdfAndPresentationMetadataNeverProduceTextWrites() throws {
        for path in ["File.bin", "Pic.jpg", "Spec.pdf", "Icon.svg", "views/main.yml", "layouts/test.yml"] {
            let item = try XCTUnwrap(AssetReference(path))
            XCTAssertNil(item.draft(data: Data("hello".utf8)), path)
        }
        XCTAssertEqual(AssetReference("makefile")?.kind, .text)
        XCTAssertEqual(AssetReference("notes.csv")?.kind, .text)
        XCTAssertEqual(AssetReference("Files/site.html")?.kind, .text)
        XCTAssertEqual(AssetReference("Files/film.mov")?.kind, .binary)
    }

    func testSheetUsesExplicitDisplayBeforeLegacyFormat() {
        XCTAssertTrue(note("_display: Sheet").displaysAsSheet)
        XCTAssertTrue(note("_format: sheet").displaysAsSheet)
        XCTAssertFalse(note("_display: markdown\n_format: sheet").displaysAsSheet)
        XCTAssertFalse(note("title: sheet").displaysAsSheet)
    }

    func testPrivateShareSnapshotIsUniqueAndCleanedOnRelease() throws {
        var first: PreparedFile? = try PreparedFile(name: "plan.txt", bytes: Data("one".utf8))
        let second = try PreparedFile(name: "plan.txt", bytes: Data("two".utf8))
        let url = try XCTUnwrap(first?.url)
        XCTAssertNotEqual(url, second.url)
        XCTAssertEqual(try Data(contentsOf: url), Data("one".utf8))
        first = nil
        XCTAssertFalse(FileManager.default.fileExists(atPath: url.path))
        XCTAssertEqual(try Data(contentsOf: second.url), Data("two".utf8))
        XCTAssertThrowsError(try PreparedFile(name: "../plan.txt", bytes: Data()))
        XCTAssertThrowsError(try PreparedFile(name: "..", bytes: Data()))
    }

    private func note(_ yaml: String) -> Note {
        Note(path: "table.md", source: "---\n\(yaml)\n---\nA,B\n1,2", modified: .distantPast)
    }
}
