import XCTest
@testable import TolariaCore

final class ViewFilterTests: XCTestCase {
    func testNestedMatchAnyWithListAndMultiRelationSurvivesSave() throws {
        let condition = ViewRule(field: "Tags", operation: .anyOf, value: #""A, B", c"#)
        let relation = ViewRule(field: "related_to", operation: .contains, value: "[[Alias]]")
        let empty = ViewRule(field: "status", operation: .empty)
        let subgroup = RuleGroup(any: true, children: [.rule(condition), .rule(relation)])
        var draft = ViewDraft(name: "Read later")
        draft.filters = RuleGroup(children: [.group(subgroup), .rule(empty)])
        let create = try ViewEdit.save(draft, replacing: nil, in: [])
        let saved = try XCTUnwrap(create.applying(to: []).first)
        XCTAssertEqual(saved.draft, draft)
        let notes = [
            note("A", "tags: ['A, B', D]"),
            note("B", "related_to: ['[[Pages|Alias]]', '[[Other]]']"),
            note("C", "tags: [c]\nstatus: Done"),
            note("D", "tags: [c]\n_archived: true"),
            note("E", "tags: [A, B]")
        ]
        XCTAssertEqual(Set(saved.rows(in: Library(notes: notes)).map(\.title)), ["A", "B"])
    }

    func testRelativeDatesUseCalendarBoundariesAndRejectInvalidDate() throws {
        let base = try XCTUnwrap(InspectorDate.parse("2024-03-31"))
        let calendar = Calendar(identifier: .gregorian)
        let leapDay = try XCTUnwrap(InspectorDate.parse("2024-02-29"))
        XCTAssertEqual(ViewDate.parse("a month ago", now: base), calendar.startOfDay(for: leapDay))
        let later = try XCTUnwrap(InspectorDate.parse("2026-03-31"))
        XCTAssertEqual(ViewDate.parse("in two years", now: base), calendar.startOfDay(for: later))
        XCTAssertNil(ViewDate.parse("2024-02-30", now: base))
        let filter = ViewRule(field: "due", operation: .before, value: "today")
        XCTAssertTrue(filter.matches(note("A", "due: 2024-03-30"), now: base))
        XCTAssertFalse(filter.matches(note("B", "due: 2024-02-30"), now: base))
        XCTAssertFalse(filter.matches(note("C", "due: 2024-03-31"), now: base))
    }

    func testLocalTimestampMembershipAndSortingRetainTheClock() throws {
        let late = note("Evening", "due: '2026-04-07T18:00:00'")
        let early = note("Morning", "due: '2026-04-07T09:00'")
        let before = ViewRule(field: "due", operation: .before, value: "2026-04-07T12:00:00")
        let reference = try XCTUnwrap(InspectorDate.parse("2026-04-07"))
        XCTAssertTrue(before.matches(early, now: reference))
        XCTAssertFalse(before.matches(late, now: reference))
        let after = ViewRule(field: "due", operation: .after, value: "today")
        XCTAssertTrue(after.matches(early, now: reference))
        XCTAssertFalse(after.matches(note("Start", "due: '2026-04-07T00:00'"), now: reference))
        let sameDate = ViewRule(field: "due", operation: .equals, value: "today")
        XCTAssertTrue(sameDate.matches(late, now: reference))
        let sorted = ViewSort("property:due:asc").ordered([late, early])
        XCTAssertEqual(sorted.map(\.title), ["Morning", "Evening"])
    }

    func testTimestampSortRespectsOffsetsAndFractions() {
        let notes = [
            note("Late", "due: '2026-04-07T09:00:00.510Z'"),
            note("Early", "due: '2026-04-07T11:00:00.400+02:00'"),
            note("First", "due: '2026-04-07T04:00-05:00'")
        ]
        let sorted = ViewSort("property:due:asc").ordered(notes)
        XCTAssertEqual(sorted.map(\.title), ["First", "Early", "Late"])
        let before = ViewRule(field: "due", operation: .before, value: "2026-04-07T09:00:00.500Z")
        XCTAssertEqual(notes.filter { before.matches($0, now: .distantPast) }.map(\.title), ["Early", "First"])
        XCTAssertNil(ViewDate.parse("2026-04-07T09:00:00bad", now: .distantPast))
        XCTAssertNil(ViewDate.parse("2026-04-07T25:00", now: .distantPast))
    }

    func testBareDaySortUsesUTCButFilteringUsesLocalMidnight() throws {
        let day = note("Day", "due: '2026-04-07'")
        let earlier = note("Earlier", "due: '2026-04-06T23:00:00Z'")
        let later = note("Later", "due: '2026-04-07T01:00:00Z'")
        let sorted = ViewSort("property:due:asc").ordered([day, later, earlier])
        XCTAssertEqual(sorted.map(\.title), ["Earlier", "Day", "Later"])
        let reference = try XCTUnwrap(InspectorDate.parse("2026-04-07"))
        let before = ViewRule(field: "due", operation: .before, value: "2026-04-07T00:01")
        XCTAssertTrue(before.matches(day, now: reference))
        XCTAssertEqual(ViewDate.parse("2026-04-07", now: reference), Calendar.current.startOfDay(for: reference))
    }

    func testRegexDraftAndConditionValidation() {
        var rule = ViewRule(field: "title", operation: .contains, value: "^book[0-9]+$", regex: true)
        XCTAssertTrue(rule.matches(note("Book42", ""), now: .distantPast))
        XCTAssertFalse(rule.matches(note("Book", ""), now: .distantPast))
        for value in ["[", "(a+)+", String(repeating: "a", count: 257)] {
            rule.value = value
            XCTAssertFalse(rule.valid)
        }
        XCTAssertFalse(ViewRule(field: "Type", operation: .noneOf, value: "").valid)
        XCTAssertTrue(ViewRule(field: "Type", operation: .nonempty).valid)
    }

    func testStatusOrderAndCreationPropertyOrder() throws {
        let notes = Library(notes: [
            note("A", "status: Finished\ncreated: 2025-01-02"),
            note("B", "status: Active\ncreated: 2025-03-02"),
            note("C", "status: Done\ncreated: 2025-01-01")
        ])
        let byStatus = try SavedView(path: "views/x.yml", source: "name: X\nsort: status:asc")
        XCTAssertEqual(byStatus.rows(in: notes).map(\.title), ["B", "C", "A"])
        let byDate = try SavedView(path: "views/y.yml", source: "name: Y\nsort: property:created:asc")
        XCTAssertEqual(byDate.rows(in: notes).map(\.title), ["C", "A", "B"])
    }

    func testDesktopSortUsesAbsoluteDateOffsetsSignedNumbersAndJoinedArrays() {
        let notes = [
            note("A", "due: 2026-06-10T23:00:00-05:00\nTags: [alpha, zeta]\nrank: -1"),
            note("B", "due: 2026-06-11T00:00:00Z\nTags: [alpha, beta]\nrank: -20"),
            note("C", "")
        ]
        for field in ["property:due:asc", "Tags:asc", "rank:asc"] {
            XCTAssertEqual(ViewSort(field).ordered(notes).map(\.title), ["B", "A", "C"])
        }
        XCTAssertEqual(ViewSort("property:rank:desc").ordered(notes).map(\.title), ["A", "B", "C"])
    }

    func testPathIsAPropertyAndCreationFallsBackToModification() {
        let older = note("A", "path: Roadmap\ncreated: 2024-01-30")
        let newer = Note(path: "Roadmap", source: "# B", modified: .distantFuture)
        let match = ViewRule(field: "path", operation: .equals, value: "Roadmap")
        XCTAssertTrue(match.matches(older, now: .distantPast))
        XCTAssertFalse(match.matches(newer, now: .distantPast))
        XCTAssertEqual(ViewSort("created:desc").ordered([older, newer]).map(\.title), ["B", "A"])
    }

    private func note(_ title: String, _ yaml: String) -> Note {
        Note(path: title + ".md", source: "---\n\(yaml)\n---\n# \(title)", modified: .distantPast)
    }
}
