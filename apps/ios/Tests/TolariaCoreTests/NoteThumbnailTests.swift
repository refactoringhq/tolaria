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

    func testLongDocumentsDoNotRequireFullTextParsingOnScroll() {
        let body = String(repeating: "Day on the trail.\n", count: 4_000)
        XCTAssertNil(image(in: body + "![[Map.jpg]]"))
        XCTAssertEqual(image(in: "![[Map.jpg]]\n" + body), "Map.jpg")
    }
}
