import XCTest
@testable import TolariaCore

final class ReadingImageTests: XCTestCase {
    func testLocalAngleDestinationsAndLinkedImagesResolveFromInventoryOnly() throws {
        let source = "Before [![Chart](<figures/Team 1.png>)](https://docs.invalid) after ![[logo.jpg]]"
        let images = ReadingInline.parse(source).compactMap(\.image)
        let chart = try XCTUnwrap(images.first)
        XCTAssertEqual(chart.alt, "Chart")
        XCTAssertEqual(chart.link, "https://docs.invalid")
        XCTAssertNil(chart.remote)
        let assets = ["Notes/figures/Team 1.png", "logo.jpg"]
        XCTAssertEqual(chart.resolve(from: "Notes/demo.md", assets: assets)?.path, assets.first)
        XCTAssertNil(chart.resolve(from: "Notes/demo.md", assets: []))
        XCTAssertEqual(images.last?.resolve(from: "Notes/demo.md", assets: assets)?.path, "logo.jpg")
    }

    func testHostileAndActiveContentNeverBecomesLocalOrRemoteMedia() throws {
        for target in ["../secret.png", "%252e%252e/a.png", "file:///tmp/p.png", "data:image/png,abc",
                       "http://insecure.invalid/art.png", "https://name:secret@remote.invalid/a", "//remote.invalid",
                       "javascript:alert(1)", "unsafe.svg", "page.html"] {
            let item = try XCTUnwrap(ReadingInline.parse("![](\(target))").first?.image, target)
            XCTAssertNil(item.resolve(from: "Notes/demo.md", assets: [target]), target)
            XCTAssertNil(item.remote, target)
        }
    }

    func testHTTPSWikiPicturesKeepTheirOriginAndExplicitLinkWithoutBecomingLocalFiles() throws {
        let source = "[![[https://img.invalid/cover.png?size=2#private|Cover]]](https://docs.invalid)"
        let picture = try XCTUnwrap(ReadingInline.parse(source).compactMap(\.image).first)
        XCTAssertEqual(picture.alt, "Cover")
        XCTAssertEqual(picture.link, "https://docs.invalid")
        XCTAssertNil(picture.resolve(from: "Trip.md", assets: ["cover.png"]))
        let target = try XCTUnwrap(picture.remote)
        XCTAssertEqual(target.host, "img.invalid")
        XCTAssertEqual(target.url.absoluteString, "https://img.invalid/cover.png?size=2")
        XCTAssertFalse(target.request.httpShouldHandleCookies)
    }

    func testWikiPicturesRejectInsecureAndAuthenticatedDownloads() throws {
        for target in ["http://img.invalid/a.png", "https://name:secret@img.invalid/a", "//img.invalid/a.png",
                       "file:///tmp/cover.png", "data:image/png,abc", "javascript:alert(1)", "Guide.png"] {
            let item = try XCTUnwrap(ReadingInline.parse("![[\(target)|Cover]]").first?.image, target)
            XCTAssertNil(item.remote, target)
        }
    }

    func testRemoteRequestContainsOnlySelectedImageURLAndNoCookiesOrBody() throws {
        let source = "private ![draft secrets](https://img.invalid/cover.png#private) [[Private Note]]"
        let media = try XCTUnwrap(ReadingInline.parse(source).compactMap(\.image).first)
        let remote = try XCTUnwrap(media.remote)
        let request = remote.request
        XCTAssertEqual(request.url?.absoluteString, "https://img.invalid/cover.png")
        XCTAssertNil(request.httpBody)
        XCTAssertFalse(request.httpShouldHandleCookies)
        XCTAssertNil(request.value(forHTTPHeaderField: "Referer"))
        XCTAssertTrue(remote.accepts(mime: "image/png", length: 10))
        XCTAssertFalse(remote.accepts(mime: "image/svg+xml", length: 10))
        XCTAssertFalse(remote.accepts(mime: "image/png", length: 32_000_000))
    }
}
