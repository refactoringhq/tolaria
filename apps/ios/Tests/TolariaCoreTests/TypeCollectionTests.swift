import XCTest
@testable import TolariaCore

final class TypeCollectionTests: XCTestCase {
    func testPluralizationMatchesDesktopAndKeepsScriptsOutsideLatinUnchanged() {
        let examples = ["Person": "People", "Responsibility": "Responsibilities", "Essay": "Essays",
                        "Box": "Boxes", "Branch": "Branches", "会議": "会議"]
        for (name, expected) in examples {
            XCTAssertEqual(TypeCollection.plural(name), expected)
        }
    }

    func testVisibleEmptyDefinitionsAndLegacyAssignmentsUseCanonicalIdentity() {
        let notes = [
            note("person.md", "type: Type\n_order: 2", "Person"),
            note("task.md", "type: Type\n_sort: title:asc\n_sidebar_label: To do\n_order: 1", "Task"),
            note("project.md", "type: Type\nvisible: false", "Project"),
            note("a.md", "type: Tasks", "Zebra"),
            note("b.md", "type: Task", "Alpha"),
            note("c.md", "type: Task\n_archived: true", "Archived")
        ]
        let collection = TypeCollection(notes: notes)
        XCTAssertEqual(collection.visible.map(\.name), ["Task", "Person"])
        XCTAssertEqual(collection.visible.map(\.label), ["To do", "People"])
        XCTAssertEqual(collection.all.count, 3)
        XCTAssertEqual(collection.counts(in: notes)["Task"], 2)
        XCTAssertEqual(collection.rows("Task", in: notes, archived: false).map(\.title), ["Alpha", "Zebra"])
        XCTAssertEqual(collection.rows("Task", in: notes, archived: true).map(\.title), ["Archived"])
    }

    func testSameTitleTargetsRemainDistinctAndEditedTypeIsExcluded() {
        let notes = [
            note("task.md", "type: Type", "Task"),
            note("Work/guide.md", "type: Note", "Guide"),
            note("Personal/guide.md", "type: Note", "Guide")
        ]
        let targets = TypeTarget.choices(in: notes, excluding: "task.md", query: "")
        XCTAssertEqual(Set(targets.map(\.link)), ["[[Work/guide]]", "[[Personal/guide]]"])
        XCTAssertEqual(TypeTarget.choices(in: notes, excluding: "task.md", query: "work").first?.link,
                       "[[Work/guide]]")
    }

    private func note(_ path: String, _ yaml: String, _ title: String) -> Note {
        Note(path: path, source: "---\n\(yaml)\n---\n# \(title)", modified: .distantPast)
    }
}
