import XCTest
@testable import TolariaCore

final class InspectorTests: XCTestCase {
    func testInspectorNeverOffersRetainedMetadataWhileTheHeaderNeedsRepair() {
        let valid = document("topic: Work\nhas: '[[Release]]'")
        for broken in ["---\ntopic: [\n---\nBody", "---\ntopic: Work\nBody"] {
            let current = valid.revised(source: broken, modified: .distantFuture)
            XCTAssertTrue(current.invalidFrontmatter)
            XCTAssertEqual(current.field("topic"), "Work")
            let snapshot = InspectorSnapshot(note: current)
            XCTAssertTrue(snapshot.occupied.isEmpty)
            XCTAssertTrue(snapshot.fields.isEmpty)
            XCTAssertTrue(snapshot.relationships.isEmpty)
        }
    }

    func testWordCountMatchesWhitespaceSplittingWithoutCountingTheHeader() throws {
        let note = document("title: Ignore all these words")
        for body in ["", note.body, " \t\r\n", "a\u{00a0}b\tc\r\n\n🇮🇹  東京 \u{2003} café",
                     "# Title\n- [x] One **word**\n", String(repeating: "a b\n", count: 40_000)] {
            XCTAssertEqual(try InspectorWordCount.count(body), body.split(whereSeparator: \.isWhitespace).count)
        }
    }

    func testCancelledWordCountDoesNotPublishAValue() async {
        let task = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            return try InspectorWordCount.count("obsolete body")
        }
        do {
            _ = try await task.value
            XCTFail("Cancelled work returned a word count")
        } catch {
            XCTAssertTrue(error is CancellationError)
        }
    }

    func testValueKindsAndDateValidation() throws {
        XCTAssertEqual(InspectorKind.allCases, [.text, .number, .date, .boolean, .status, .url, .list, .color])
        XCTAssertEqual(InspectorKind.date.value("2/29/24"), "2024-02-29")
        XCTAssertEqual(InspectorKind.date.value("2024-02-29T15:00:00"), "2024-02-29")
        XCTAssertEqual(InspectorKind.date.value(""), "")
        XCTAssertNil(InspectorKind.date.value("02/29/2025"))
        XCTAssertNil(InspectorKind.date.value("2025-02-30"))
        XCTAssertEqual(InspectorKind.boolean.value("on"), "true")
        XCTAssertEqual(InspectorKind.boolean.value("No"), "false")
        XCTAssertEqual(InspectorKind.number.value(" -42.50 "), "-42.5")
        XCTAssertNil(InspectorKind.number.value("nan"))
        XCTAssertNil(InspectorKind.number.value("100%"))
        XCTAssertNil(InspectorKind.number.value(""))
        XCTAssertEqual(InspectorKind.text.value(""), "")
        XCTAssertEqual(InspectorKind.color.value("#2188aa"), "#2188aa")
        XCTAssertNil(InspectorKind.url.value("javascript:alert()"))
        XCTAssertEqual(InspectorKind.url.value("https://example.test/a"), "https://example.test/a")
    }

    func testTagsWithEmbeddedCommasAndCompletion() throws {
        let draft = "Code, \"Last, First\", ba"
        let completed = InspectorList.completing(draft, with: "Base")
        let tokens = try XCTUnwrap(InspectorKind.list.value(completed))
        let saved = try document("").setting("tags", to: tokens)
        XCTAssertEqual(parse(saved).tags, ["Code", "Last, First", "Base"])
        XCTAssertEqual(InspectorList.completing("A, b, a", with: "A"), "b, A")
        XCTAssertNil(InspectorKind.list.value("a, \"unclosed"))
    }

    func testKindsRespectSourceTypesAndSystemFields() {
        let note = document("""
        'Is A': '[[Project]]'
        _favorite: true
        Label: "123"
        Copies: 2
        Steps: [one]
        color: '#880000'
        live: true
        Deadline: 2026-03-06
        Website: 'https://example.test'
        Status: Reviewed
        """)
        let snapshot = InspectorSnapshot(note: note)
        let kinds = Dictionary(uniqueKeysWithValues: snapshot.fields.map { ($0.key, $0.kind) })
        XCTAssertEqual(kinds["Label"], .text)
        XCTAssertEqual(kinds["Copies"], .number)
        XCTAssertEqual(kinds["Steps"], .list)
        XCTAssertEqual(kinds["color"], .color)
        XCTAssertEqual(kinds["live"], .boolean)
        XCTAssertEqual(kinds["Deadline"], .date)
        XCTAssertEqual(kinds["Website"], .url)
        XCTAssertEqual(kinds["Status"], .status)
        XCTAssertEqual(kinds.count, 8)
        XCTAssertFalse(snapshot.canAdd("type"))
        XCTAssertFalse(snapshot.canAdd("Favorite"))
        XCTAssertFalse(snapshot.canAdd("status"))
        XCTAssertTrue(snapshot.canAdd("New field"))
    }

    func testRelationshipChangesKeepOtherReferencesAndAliases() throws {
        let note = document("""
        Manager: '[[team/jules.md|Jules]]'
        Tags: [alpha]
        """)
        let snapshot = InspectorSnapshot(note: note)
        let relation = try XCTUnwrap(snapshot.relationships.first)
        XCTAssertEqual(relation.links.first?.target, "team/jules.md")
        XCTAssertEqual(relation.links.first?.display, "Jules")
        let extended = try snapshot.adding("Other", for: "manager")
        let source = try note.setting("Manager", to: extended)
        let next = InspectorSnapshot(note: parse(source))
        let group = try XCTUnwrap(next.relationships.first)
        XCTAssertEqual(group.links.map(\.target), ["team/jules.md", "Other"])
        XCTAssertThrowsError(try next.adding("Other", for: "Manager"))
        XCTAssertThrowsError(try next.adding("Unrelated", for: "tags"))
        let revised = try group.removing(1)
        let final = parse(try parse(source).setting("Manager", to: revised))
        XCTAssertEqual(final.field("Manager"), "[[team/jules.md|Jules]]")
        XCTAssertNil(try relation.removing(0))
        XCTAssertEqual(final.tags, ["alpha"])
    }

    private func document(_ yaml: String) -> Note {
        parse("---\n" + yaml + "\n---\nBody")
    }

    private func parse(_ text: String) -> Note {
        Note(path: "test.md", source: text, modified: .distantPast)
    }
}
