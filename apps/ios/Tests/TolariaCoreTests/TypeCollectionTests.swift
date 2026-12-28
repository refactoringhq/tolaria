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

    func testCountsFollowPendingArchiveRestoreAndDeletionAcrossAliases() {
        let task = note("task.md", "type: Type\n_sidebar_label: To do", "Task")
        let current = note("now.md", "type: Tasks", "Now")
        let old = note("later.md", "type: Task\n_archived: true", "Later")
        let remove = note("remove.md", "type: To do", "Remove")
        let notes = [task, current, old, remove]
        let collection = TypeCollection(notes: notes)
        let library = Library(notes: notes)
        let changes: [ListEdit] = [
            .flag(FlagEdit(vault: "desk", note: current, key: "_archived", enabled: true)),
            .bulk(ListAdmission(vault: "desk", notes: [old]), .restore),
            .delete(ListAdmission(vault: "desk", notes: [remove]))
        ]
        let pending = ListProjection(changes, vault: "desk", library: library)
        let totals = collection.counts(in: notes, pending: pending)
        XCTAssertEqual(totals["Task"], 1)
        XCTAssertEqual(totals["Task"], library.scopeCounts(.type("Tasks"), catalog: collection, pending: pending).open)
        XCTAssertEqual(collection.counts(in: notes)["Task"], 2)
        let replaced = current.revised(source: "# Replaced", modified: .distantFuture)
        let fresh = library.replacing(replaced)
        XCTAssertEqual(collection.counts(in: fresh.notes, pending: pending)["Note"], 1)
    }

    func testCanonicalNamesRespectDefinitionChangesAndUnseenInput() {
        let renamed = note("type.md", "type: Type\n_sidebar_label: Work", "Project")
        let names = ["Work", "Projects", "Work", "Notes"]
        let original = TypeCollection(names: names, definitions: [])
        let current = TypeCollection(names: names, definitions: [renamed].compactMap(TypeDefinition.init))
        XCTAssertEqual(current.canonical("Work"), "Project")
        XCTAssertEqual(current.canonical("Projects"), "Project")
        XCTAssertEqual(current.canonical("PROJECTS"), "Project")
        XCTAssertEqual(current.canonical("Notes"), "Note")
        XCTAssertEqual(original.canonical("Work"), "Work")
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
