import XCTest
@testable import TolariaCore

final class InspectorCompletionTests: XCTestCase {
    func testChoiceInAnOpenQuoteKeepsTheEarlierEntriesThroughSave() throws {
        let draft = #"Keep, "Last, First", "New, Y"#
        XCTAssertNil(InspectorKind.list.value(draft))
        let completed = InspectorList.completing(draft, with: "New, York")
        XCTAssertEqual(completed, #"Keep, "Last, First", "New, York""#)
        let encoded = try XCTUnwrap(InspectorKind.list.value(completed))
        let original = note("tags: [Keep]")
        let saved = try original.setting("tags", to: encoded, kind: .list)
        let reopened = Note(path: original.path, source: saved, modified: .distantPast)
        XCTAssertEqual(reopened.tags, ["Keep", "Last, First", "New, York"])
        XCTAssertEqual(reopened.body, original.body)
    }

    func testSingleQuotesDoubledApostrophesAndEscapedQuotesStayWithinTheirItems() {
        let draft = #"'D''Angelo, Jo', "A \"B\"", 'O''Hare, C"#
        let completed = InspectorList.completing(draft, with: "O'Hare, Chicago")
        XCTAssertEqual(InspectorList.parts(completed), ["D'Angelo, Jo", #"A "B""#, "O'Hare, Chicago"])
        let second = InspectorList.completing(#"A, "B, \"C"#, with: #"B, "City""#)
        XCTAssertEqual(InspectorList.parts(second), ["A", #"B, "City""#])
    }

    func testInvalidEarlierItemIsNeverThrownAway() {
        for text in [#""A"oops, B"#, #"A, "invalid\q", B"#, #"A, "invalid\"#] {
            XCTAssertNil(InspectorKind.list.value(text))
            XCTAssertEqual(InspectorList.completing(text, with: "Better"), text)
        }
    }

    func testSuggestionQueryUsesTheLastSegmentAndTheOriginalListValues() throws {
        let notes = [note(#"Places: ["New, York", "New, Jersey", "Newcastle", "Paris", "new, york"]"#)]
        let options = try XCTUnwrap(InspectorList.Suggestions(#""NEW, JERSEY", "New, Y"#, multiple: true))
        XCTAssertEqual(options.values(for: "places", in: notes), ["New, York"])
        let open = try XCTUnwrap(InspectorList.Suggestions(#""New, Jersey", "#, multiple: true))
        XCTAssertEqual(open.values(for: "Places", in: notes), ["New, York", "Newcastle", "Paris"])
        XCTAssertNil(InspectorList.Suggestions(#"A, "broken"x, B"#, multiple: true))
    }

    func testSingleValueSearchTreatsACommaAsPartOfTheQuery() throws {
        let query = try XCTUnwrap(InspectorList.Suggestions("New, Y", multiple: false))
        XCTAssertTrue(query.matches("New, York"))
        XCTAssertFalse(query.matches("Yellow"))
    }

    func testListQueriesKeepSignedNumbersAndPunctuationDistinct() throws {
        let options = try XCTUnwrap(InspectorList.Suggestions("-1, A-B, ", multiple: true))
        XCTAssertTrue(options.matches("1"))
        XCTAssertTrue(options.matches("A B"))
        XCTAssertFalse(options.matches("a-b"))
        XCTAssertFalse(options.matches("-1"))
    }

    func testAddingToAScalarPresentedAsAListKeepsItsOriginalCommas() throws {
        for name in ["keywords", "places"] {
            let item = note(name + ": \"New, York\"")
            let snapshot = InspectorSnapshot(note: item, displayModes: ["places": .list])
            let field = try XCTUnwrap(snapshot.fields.first)
            XCTAssertEqual(field.kind, .list)
            let draft = InspectorList.completing(field.text + ", Pa", with: "Paris")
            let encoded = try XCTUnwrap(field.kind.value(draft))
            let saved = try item.setting(name, to: encoded, kind: field.kind)
            let reopened = Note(path: item.path, source: saved, modified: .distantPast)
            XCTAssertEqual(reopened.property(name)?.items, ["New, York", "Paris"])
        }
    }

    func testStatusChoicesKeepTheSelectedSpellingAndPrioritizeTheCurrentType() {
        let type = note(#"Status: [Draft, "In progress", Done, "Ready, pending review"]"#)
        let notes = [note("status: DONE"), note("Status: Awaiting review"), note("status: ' '")]
        let choices = InspectorSchema.statusChoices(current: "In Progress", definition: type, notes: notes)
        XCTAssertEqual(choices, ["In Progress", "Draft", "Done", "Ready, pending review", "Awaiting review"])
    }

    func testStatusChoicesAreBoundedWithoutDroppingTheActiveDraft() {
        let notes = (1...30).map { note("status: Stage " + String($0)) }
        let choices = InspectorSchema.statusChoices(current: "Pending", definition: nil, notes: notes)
        XCTAssertEqual(choices, ["Pending"] + (1...8).map { "Stage " + String($0) })
        XCTAssertTrue(InspectorSchema.statusChoices(current: "", definition: nil, notes: []).isEmpty)
    }

    private func note(_ yaml: String) -> Note {
        Note(path: "Plan.md", source: "---\n" + yaml + "\n---\n# Plan\n", modified: .distantPast)
    }
}
