import XCTest
@testable import TolariaCore

final class NoteThumbnailTests: XCTestCase {
    private func image(in body: String) -> String? {
        NoteThumbnail.first(in: body, path: "Trips/Notes.md",
                            assets: ["Trips/Lago.png", "Lago.png", "Tickets.pdf", "Map.jpg"])?.path
    }

    func testUsesTheFirstLocalPictureWithTheReadersPathRules() {
        let body = "![Missing](absent.png)\n![[Tickets.pdf]]\n![](./Lago.png)\n![[Map.jpg]]"
        XCTAssertEqual(image(in: body), "Trips/Lago.png")
        XCTAssertEqual(image(in: "![[Map.jpg|Trail map]]"), "Map.jpg")
    }

    func testSkipsCodeAndNeverFetchesRemotePicturesOrReadsOutsideTheVault() {
        let body = [
            "~~~", "![[Map.jpg]]", "~~~", "\u{60}![](Lago.png)\u{60}",
            "![](https://example.invalid/Lago.png)", "![](../../Map.jpg)", "![](file:///Map.jpg)"
        ].joined(separator: "\n")
        XCTAssertNil(image(in: body))
    }

    func testReserveSpaceOnlyForPossibleImagesInTheOpeningExcerpt() {
        XCTAssertFalse(NoteThumbnail.mayHavePicture(in: "# Field\n\n[Map](Map.jpg)"))
        XCTAssertFalse(NoteThumbnail.mayHavePicture(in: String(repeating: "a", count: 8192) + "![](Map.jpg)"))
        XCTAssertTrue(NoteThumbnail.mayHavePicture(in: "# Field\n![[Map.jpg|Trail map]]"))
        XCTAssertTrue(NoteThumbnail.mayHavePicture(in: "![Lake](../lake.png)"))
    }

    func testOnlyTheDepartingRowCanKeepItsOwnPictureAcrossAnInventoryChange() {
        let root = URL(fileURLWithPath: "/sample")
        let vault = Vault(id: "sample", label: "Sample", alias: nil, root: root, repositoryURL: nil)
        let other = Vault(id: "second", label: "Other", alias: nil, root: root, repositoryURL: nil)
        let note = Note(path: "Maps/Stop.md", source: "![Lake](../lake.png)", modified: Date(timeIntervalSince1970: 1))
        let moved = Note(path: "Field/Maps/Stop.md", source: note.source, modified: note.modified)
        let edited = note.revised(source: "![](new.png)", modified: note.modified)
        let old = NoteThumbnail.Request(note: note, vault: vault, revision: UUID())
        let fresh = NoteThumbnail.Request(note: note, vault: vault, revision: UUID())
        XCTAssertTrue(old.matches(old, departing: false))
        XCTAssertFalse(old.matches(fresh, departing: false))
        XCTAssertTrue(old.matches(fresh, departing: true))
        XCTAssertFalse(old.matches(.init(note: moved, vault: vault, revision: old.revision), departing: true))
        XCTAssertFalse(old.matches(.init(note: edited, vault: vault, revision: old.revision), departing: true))
        XCTAssertFalse(old.matches(.init(note: note, vault: other, revision: old.revision), departing: true))
    }

    func testLongDocumentsDoNotRequireFullTextParsingOnScroll() {
        let body = String(repeating: "Day on the trail.\n", count: 4_000)
        XCTAssertNil(image(in: body + "![[Map.jpg]]"))
        XCTAssertEqual(image(in: "![[Map.jpg]]\n" + body), "Map.jpg")
    }
}
