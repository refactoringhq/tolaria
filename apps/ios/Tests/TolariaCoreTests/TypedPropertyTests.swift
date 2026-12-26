import XCTest
@testable import TolariaCore

final class TypedPropertyTests: XCTestCase {
    func testChangingKindWithoutChangingVisibleDigitsRespectsQuotesAndPreservesDocument() throws {
        let source = "\u{FEFF}---\r\nLabel: \"123\" # retain\r\nNested: {key: value}\r\n---\r\n# 🧑🏿‍💻\nBody"
        let initial = note(source)
        XCTAssertEqual(try field("Label", in: initial).kind, .text)
        let numeric = try save(initial, kind: .number, text: "123")
        XCTAssertEqual(try field("Label", in: numeric).kind, .number)
        XCTAssertEqual(numeric.property("Label")?.plain, true)
        let expected = source.replacingOccurrences(of: "\"123\"", with: "123")
        XCTAssertTrue(numeric.source.utf8.elementsEqual(expected.utf8))
        let restored = try save(numeric, kind: .text, text: "123")
        XCTAssertEqual(try field("Label", in: restored).kind, .text)
        XCTAssertTrue(restored.source.utf8.elementsEqual(source.utf8))
    }

    func testTextNeverInfersScalarOrSequenceFromContent() throws {
        for text in ["true", "false", "123", "001", "0.5", "[a,b]", "[]", "[not: a list]", ""] {
            let result = try save(note("# Body"), kind: .text, text: text)
            let item = try XCTUnwrap(result.property("Label"))
            XCTAssertFalse(item.plain, text)
            XCTAssertFalse(item.isList, text)
            XCTAssertEqual(item.text, text)
            XCTAssertEqual(try field("Label", in: result).kind, .text)
            XCTAssertEqual(result.body, "# Body")
        }
    }

    func testBooleanConversionsIgnorePriorQuotedScalarStyle() throws {
        let string = note("---\nLabel: 'true'\n---\nBody")
        let boolean = try save(string, kind: .boolean, text: "true")
        XCTAssertEqual(try field("Label", in: boolean).kind, .boolean)
        XCTAssertEqual(boolean.property("Label")?.plain, true)
        XCTAssertEqual(boolean.source, "---\nLabel: true\n---\nBody")
        let restored = try save(boolean, kind: .text, text: "true")
        XCTAssertEqual(try field("Label", in: restored).kind, .text)
        XCTAssertEqual(restored.property("Label")?.plain, false)
    }

    func testListAndTextCanSwapShapeAtEqualDisplayText() throws {
        let list = note("---\nLabel: [a, b] # keep\nOther: true\n---\n")
        let text = try save(list, kind: .text, text: "a, b")
        XCTAssertEqual(text.source, "---\nLabel: \"a, b\" # keep\nOther: true\n---\n")
        XCTAssertEqual(try field("Label", in: text).kind, .text)
        let restored = try save(text, kind: .list, text: "a, b")
        XCTAssertEqual(restored.property("Label")?.items, ["a", "b"])
        XCTAssertEqual(try field("Label", in: restored).kind, .list)
        let one = try save(restored, kind: .list, text: "\"Last, First\"")
        XCTAssertEqual(one.property("Label")?.items, ["Last, First"])
        XCTAssertEqual(try field("Label", in: one).kind, .list)
    }

    func testPlainNumberAndBooleanTakePrecedenceOverStringKeySuggestions() throws {
        let original = note("---\nWebsite: '42'\nStatus: 'true'\n---\nBody")
        let number = try save(original, kind: .number, text: "42", key: "Website")
        XCTAssertEqual(try field("Website", in: number).kind, .number)
        let flag = try save(number, kind: .boolean, text: "true", key: "Status")
        XCTAssertEqual(try field("Status", in: flag).kind, .boolean)
    }

    func testStringBackedKindsNeverBecomeYamlContainersOrPlainLiterals() throws {
        let text = note("# Body")
        let date = try save(text, kind: .date, text: "2/29/24", key: "Deadline")
        let status = try save(date, kind: .status, text: "[a,b]", key: "Status")
        let url = try save(status, kind: .url, text: "https://example.invalid", key: "Link")
        let color = try save(url, kind: .color, text: "#630", key: "Color")
        for key in ["Deadline", "Status", "Link", "Color"] {
            let item = try XCTUnwrap(color.property(key))
            XCTAssertFalse(item.plain)
            XCTAssertFalse(item.isList)
        }
        XCTAssertEqual(color.field("Deadline"), "2024-02-29")
        XCTAssertEqual(color.field("Status"), "[a,b]")
    }

    func testChangingAnotherFieldKeepsOriginalStyleAndUntypedSystemBehavior() throws {
        let initial = note("---\nLabel: '123' # original\n---\nBody")
        XCTAssertEqual(try save(initial, kind: .text, text: "123").source, initial.source)
        let tags = try note(initial.setting("tags", to: "one, two"))
        XCTAssertEqual(tags.tags, ["one", "two"])
        let flag = try note(tags.setting("_favorite", to: "true"))
        XCTAssertTrue(flag.favorite)
        XCTAssertTrue(flag.source.contains("Label: '123' # original"))
        let removed = try note(flag.setting("Label", to: nil, kind: .number))
        XCTAssertNil(removed.property("Label"))
        XCTAssertTrue(removed.source.contains("# original"))
    }

    private func note(_ text: String) -> Note {
        Note(path: "test.md", source: text, modified: .distantPast)
    }

    private func field(_ key: String, in note: Note) throws -> InspectorField {
        try XCTUnwrap(InspectorSnapshot(note: note).fields.first { $0.key == key })
    }

    private func save(_ original: Note, kind: InspectorKind, text: String, key: String = "Label") throws -> Note {
        let converted = try XCTUnwrap(kind.value(text))
        return try note(original.setting(key, to: converted, kind: kind))
    }
}
