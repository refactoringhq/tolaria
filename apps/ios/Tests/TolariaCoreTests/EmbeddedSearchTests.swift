import XCTest
@testable import TolariaCore

final class EmbeddedSearchTests: XCTestCase {
    func testRichSearchExcludesCaptionsPathsTitlesAndLinkedPictures() throws {
        let objects = [
            "![](attachments/Summer.png)",
            "![Summer](attachments/photo.png)",
            "![[attachments/Summer.png|Summer]]",
            #"[![Summer](<images/a ) Summer.png> "Summer")](https://example.org/Summer)"#,
            #"![a\]Summer](images/album(Summer(2)).jpg "Summer (2008)")"#,
            #"![](images/escaped\)Summer.png)"#,
            "![Summer](https://example.org/Summer?q=Summer)"
        ]
        for object in objects {
            let text = "🍎 Summer \(object) **Summer**"
            let rich = NoteTextSearch(text, query: "Summer", rich: true)
            XCTAssertEqual(rich.ranges.count, 2, object)
            let all = try XCTUnwrap(rich.replacement(in: text, at: nil, value: "Winter"))
            XCTAssertEqual(all.applying(to: text), "🍎 Winter \(object) **Winter**")
            let one = try XCTUnwrap(rich.replacement(in: text, at: 1, value: ""))
            XCTAssertEqual(one.applying(to: text), "🍎 Summer \(object) ")
            let raw = NoteTextSearch(text, query: "Summer")
            XCTAssertGreaterThan(raw.ranges.count, 2)
            let source = try XCTUnwrap(raw.replacement(in: text, at: nil, value: "Spring"))
            XCTAssertEqual(source.applying(to: text), text.replacingOccurrences(of: "Summer", with: "Spring"))
        }
    }

    func testARegexCannotConsumeAnImageOrSpanAcrossOne() throws {
        let text = "left![](p.png)right![[t.png]]right"
        for query in ["left.*right", #"left[\s\S]+right"#, "leftright", "png", #"\!"#] {
            let rich = NoteTextSearch(text, query: query, regex: true, rich: true)
            XCTAssertTrue(rich.ranges.isEmpty, query)
            XCTAssertNil(rich.replacement(in: text, at: nil, value: ""))
        }
        let sides = NoteTextSearch(text, query: "(left|right)", regex: true, rich: true)
        let all = try XCTUnwrap(sides.replacement(in: text, at: nil, value: "<$1>"))
        XCTAssertEqual(all.applying(to: text), "<left>![](p.png)<right>![[t.png]]<right>")
    }

    func testCodeExamplesAndOrdinaryLinkLabelsRemainSearchable() throws {
        let text = "\u{60}![](Summer.png)\u{60}\r\n~~~\r\n![[Summer.jpg]]\r\n~~~\r\n[Summer](Summer.md) ![](Summer.png)"
        let rich = NoteTextSearch(text, query: "Summer", rich: true)
        XCTAssertEqual(rich.ranges.count, 3)
        let all = try XCTUnwrap(rich.replacement(in: text, at: nil, value: "Fall"))
        let expected = "\u{60}![](Fall.png)\u{60}\r\n~~~\r\n![[Fall.jpg]]\r\n~~~\r\n[Fall](Summer.md) ![](Summer.png)"
        XCTAssertEqual(all.applying(to: text), expected)
    }

    func testReadingAndEditingAgreeOnEscapesAndBalancedAttachments() throws {
        let source = #"[![Lake\] View](<pics/one (two).png> "Title )")](https://example.org/a(b))"#
            + " ![](dir(x(y))/map.png)"
        let images = ReadingInline.parse(source).compactMap(\.image)
        XCTAssertEqual(images.map(\.alt), ["Lake] View", ""])
        XCTAssertEqual(images.first?.link, "https://example.org/a(b)")
        XCTAssertEqual(images.last?.target, "dir(x(y))/map.png")
        XCTAssertTrue(NoteTextSearch(source, query: "map", rich: true).ranges.isEmpty)
    }

    func testInvalidStartsCannotSwallowTheNextValidImage() throws {
        for prefix in ["\u{60}![\u{60}", "\\![", "![](unfinished("] {
            let text = prefix + " Summer ![](Summer.png)"
            let rich = NoteTextSearch(text, query: "Summer", rich: true)
            let all = try XCTUnwrap(rich.replacement(in: text, at: nil, value: "Fall"))
            XCTAssertEqual(all.applying(to: text), prefix + " Fall ![](Summer.png)")
        }
    }

    func testLinksWithMixedLabelsHideTheOuterDestinationButKeepTheProse() throws {
        let photo = "![]( <pics/a ) Summer.png> )"
        for label in [photo + " Summer", "Summer " + photo, "Summer ![map](x.png) " + photo] {
            let text = "[" + label + "](https://example.org/Summer)"
            let rich = NoteTextSearch(text, query: "Summer", rich: true)
            XCTAssertEqual(rich.ranges.count, 1)
            let edit = try XCTUnwrap(rich.replacement(in: text, at: nil, value: "Fall"))
            let result = edit.applying(to: text)
            XCTAssertTrue(result.hasSuffix("](https://example.org/Summer)"))
            XCTAssertTrue(result.contains(photo))
            XCTAssertTrue(result.contains("Fall"))
        }
    }

    func testBracketsInsidePathsDoNotCloseOrExtendAnEnclosingLink() throws {
        for name in ["a].png", "a[.png", "a(]).png", "a[b].png"] {
            let suffix = " [Map ![](assets/\(name))](Summer.md)"
            let text = "Summer" + suffix
            let rich = NoteTextSearch(text, query: "Summer", rich: true)
            let all = try XCTUnwrap(rich.replacement(in: text, at: nil, value: "Fall"))
            XCTAssertEqual(all.applying(to: text), "Fall" + suffix)
            XCTAssertEqual(ReadingInline.parse(text).compactMap(\.image).first?.link, "Summer.md")
        }
    }

    func testManyIncompleteImageOpenersLeaveTheFinalImageIntact() {
        let broken = String(repeating: "![](![](<", count: 800)
        let text = broken + " ![](map.png) and map"
        let found = NoteTextSearch(text, query: "map", rich: true)
        XCTAssertEqual(found.ranges, [(text as NSString).range(of: "map", options: .backwards)])
    }

    func testQuotedProseAndLiteralLinkMarkersCannotHideAnImage() throws {
        for text in [#"See (caption "Summer ![](Summer.png)")"#, "\u{60}](<\u{60} Summer ![](Summer.png) >"] {
            let rich = NoteTextSearch(text, query: "Summer", rich: true)
            XCTAssertEqual(rich.ranges.count, 1)
            let all = try XCTUnwrap(rich.replacement(in: text, at: nil, value: "Fall"))
            XCTAssertTrue(all.applying(to: text).contains("![](Summer.png)"))
            XCTAssertEqual(ReadingInline.parse(text).compactMap(\.image).first?.target, "Summer.png")
        }
    }

    func testMixedLinkInTheReaderKeepsItsCaptionAndLinkedPictures() {
        let source = "[Map ![A](a.png) with ![](b.png) here](Guide.md)"
        let display = ReadingInline.parse(source)
        XCTAssertEqual(display.compactMap(\.image).map(\.target), ["a.png", "b.png"])
        XCTAssertEqual(display.compactMap(\.image).compactMap(\.link), ["Guide.md", "Guide.md"])
        let pieces = display.filter { $0.style == .link }
        XCTAssertEqual(pieces.map(\.label), ["Map ", " with ", " here"])
        XCTAssertEqual(pieces.compactMap(\.destination), Array(repeating: "Guide.md", count: 3))
    }

    func testDeletingAllCaptionMatchesKeepsImageBytesAndTheirContainers() throws {
        let text = "Summer\n\n![Summer](a.png) [![Summer](b.png)](Summer.md) ![[Summer.png]]"
        let found = NoteTextSearch(text, query: "Summer", rich: true)
        let all = try XCTUnwrap(found.replacement(in: text, at: nil, value: ""))
        XCTAssertEqual(all.applying(to: text), String(text.dropFirst(6)))
    }
}
