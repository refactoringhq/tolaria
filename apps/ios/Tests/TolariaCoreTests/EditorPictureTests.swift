import XCTest
@testable import TolariaCore

final class EditorPictureTests: XCTestCase {
    let path = "Notes/Field.md"
    let files = ["Notes/Map 2.png", "Guide.jpg", "attachments/Plant.png", "Notes/Score.pdf"]

    func testPreviewsShareParagraphSpaceWithoutChangingUTF16Offsets() throws {
        let first = "🌿 ![Plant](attachments/Plant.png) ![[Guide.jpg|Photo]]\r\n"
        let second = "🇮🇹 ![Map](./Map%202.png)"
        let rows = rows(in: first + second)
        XCTAssertEqual(rows.count, 2)
        let plants = try XCTUnwrap(rows.first)
        XCTAssertEqual(plants.range, NSRange(location: 0, length: first.utf16.count))
        XCTAssertEqual(plants.pictures.map(\.label), ["Plant", "Photo"])
        XCTAssertEqual(plants.pictures.map(\.file.path), ["attachments/Plant.png", "Guide.jpg"])
        let map = try XCTUnwrap(rows.last)
        XCTAssertEqual(map.range, NSRange(location: first.utf16.count, length: second.utf16.count))
        XCTAssertEqual(map.pictures.first?.file.path, "Notes/Map 2.png")
    }

    func testPreviewPlanOmitsCodeMissingExternalAndUnsafeReferences() {
        let body = [
            "![](Missing.jpg)", "![PDF](Score.pdf)", "![](https://test.invalid/Guide.jpg)",
            "![](file:///Guide.jpg)", "![](../../Guide.jpg)", "![](%2e%2e/Guide.jpg)",
            "![](/Guide.jpg)", "![](.hidden/Guide.jpg)", "\u{60}![](Guide.jpg)\u{60}",
            "~~~", "![[Guide.jpg]]", "~~~"
        ].joined(separator: "\n")
        XCTAssertTrue(rows(in: body).isEmpty)
    }

    func testTargetStaysLocalEvenForLinkedPicturesAndAltTextFallsBackToTheFilename() throws {
        let note = "[![](../Guide.jpg)](https://test.invalid)"
        let image = try XCTUnwrap(rows(in: note).first?.pictures.first)
        XCTAssertEqual(image.file.path, "Guide.jpg")
        XCTAssertEqual(image.label, "Guide.jpg")
        XCTAssertEqual(rows(in: note, assets: []).count, 0)
    }

    func testDisplayBoundsForSingleAndAdjacentPicturesDoNotOverlapTheTextOrEachOther() throws {
        let both = try XCTUnwrap(rows(in: "![[Guide.jpg]] ![[Guide.jpg]]").first)
        let region = CGRect(x: 24, y: 30, width: 304, height: EditorPictureRow.height)
        let frames = both.frames(in: region)
        XCTAssertEqual(frames.count, 2)
        let first = try XCTUnwrap(frames.first)
        let last = try XCTUnwrap(frames.last)
        XCTAssertTrue(region.contains(first))
        XCTAssertTrue(region.contains(last))
        XCTAssertGreaterThan(last.minX, first.maxX)
        XCTAssertGreaterThan(first.height, 100)
        let single = try XCTUnwrap(rows(in: "![[Guide.jpg]]").first)
        let frame = try XCTUnwrap(single.frames(in: region).first)
        XCTAssertEqual(frame.width, region.width)
        XCTAssertTrue(region.contains(frame))
        XCTAssertTrue(single.frames(in: .zero).isEmpty)
    }

    func testWikiTargetsPreferTheVaultAndOrdinaryPicturesPreferTheCurrentFolder() throws {
        let text = "![[Guide.jpg|Photo]] ![Photo](Guide.jpg) ![[./Guide.jpg]] [![[Guide.jpg]]](https://test.invalid)"
        let inventory = ["Notes/Guide.jpg", "Guide.jpg"]
        let row = try XCTUnwrap(rows(in: text, assets: inventory).first)
        let expected = ["Guide.jpg", "Notes/Guide.jpg", "Notes/Guide.jpg", "Guide.jpg"]
        XCTAssertEqual(row.pictures.map(\.file.path), expected)
        let reader = ReadingInline.parse(text).compactMap(\.image)
        XCTAssertEqual(reader.compactMap { $0.resolve(from: path, assets: inventory)?.path }, expected)
    }

    func testReaderTapUsesTheExactFileEvenIfAnotherFolderHasItsOwnCopy() throws {
        let inventory = ["Notes/Guide.jpg", "Guide.jpg"]
        let text = "![[Guide.jpg]] [![[Guide.jpg]]](https://test.invalid)"
        let reader = ReadingInline.parse(text).compactMap(\.image)
        let first = try XCTUnwrap(reader.first)
        let last = try XCTUnwrap(reader.last)
        let local = try XCTUnwrap(first.resolve(from: path, assets: inventory))
        XCTAssertEqual(first.action(local: local), .file(local))
        XCTAssertEqual(last.action(local: local), .follow("https://test.invalid"))
        XCTAssertNil(first.action(local: nil))
    }

    func testInactiveCaptionUsesOnlyTheLabelOrFileNameWithNoOuterMarkup() throws {
        let line = "🦋 [![Fig. 1](Guide.jpg)](https://test.invalid) ![](attachments/Plant.png) ![[Guide.jpg|Photo]]"
        let row = try XCTUnwrap(rows(in: line).first)
        let captions = row.pictures.map { (line as NSString).substring(with: $0.caption) }
        XCTAssertEqual(captions, ["Fig. 1", "Plant.png", "Photo"])
        for picture in row.pictures {
            XCTAssertEqual(NSIntersectionRange(picture.range, picture.caption), picture.caption)
        }
    }

    func testThumbnailSizesAreBoundedForDenseAndWideDocuments() {
        let small = CGSize(width: 44, height: EditorPictureRow.height)
        let wide = CGSize(width: 1200, height: EditorPictureRow.height)
        XCTAssertLessThanOrEqual(EditorPictureRow.pixels(for: small, scale: 3), 256)
        XCTAssertEqual(EditorPictureRow.pixels(for: wide, scale: 2), 768)
    }

    func testNarrowWindowsKeepLargeTouchTargetsAndTheOtherReferences() throws {
        let line = Array(repeating: "![[Guide.jpg]]", count: 30).joined(separator: " ")
        let row = try XCTUnwrap(rows(in: line).first)
        let region = CGRect(x: 0, y: 0, width: 220, height: EditorPictureRow.height)
        let frames = row.frames(in: region)
        XCTAssertEqual(row.pictures.count, 30)
        XCTAssertEqual(frames.count, 4)
        XCTAssertTrue(frames.allSatisfy { region.contains($0) && $0.width >= 44 })
    }

    private func rows(in text: String, assets: [String]? = nil) -> [EditorPictureRow] {
        let syntax = MarkdownSyntax.tokens(in: text)
        return EditorPictureRow.resolve(text, syntax: syntax, path: path, assets: Set(assets ?? files))
    }
}
