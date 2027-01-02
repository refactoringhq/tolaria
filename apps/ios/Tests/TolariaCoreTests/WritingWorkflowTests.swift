import XCTest
@testable import TolariaCore

final class WritingWorkflowTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_700_000_000)

    func testPreferencesAreLocalToEachVaultAndDoNotWriteDefaultsOnRead() throws {
        try withPreferences { defaults in
            let first = WritingWorkflow(vault: "first", defaults: defaults)
            XCTAssertTrue(first.organizeExplicitly)
            XCTAssertFalse(first.advanceAfterFiling)
            let keys = defaults.dictionaryRepresentation().keys
            first.organizeExplicitly = false
            first.advanceAfterFiling = true
            let reopened = WritingWorkflow(vault: "first", defaults: defaults)
            XCTAssertFalse(reopened.organizeExplicitly)
            XCTAssertTrue(reopened.advanceAfterFiling)
            let another = WritingWorkflow(vault: "second", defaults: defaults)
            XCTAssertTrue(another.organizeExplicitly)
            XCTAssertFalse(another.advanceAfterFiling)
            XCTAssertEqual(Set(defaults.dictionaryRepresentation().keys).subtracting(keys).count, 2)
        }
    }

    func testExplicitCreationKeepsTheOriginalDraftBytesAndInboxRemainsACaptureTarget() throws {
        try withPreferences { defaults in
            let workflow = WritingWorkflow(vault: "book", defaults: defaults)
            XCTAssertFalse(workflow.filesNewNote(in: .folder("Trips")))
            let original = try make(workflow, in: .folder("Trips"))
            XCTAssertEqual(original.source, "---\ntype: Note\n---\n\n# \n\n")
            workflow.organizeExplicitly = false
            for scope in [CollectionScope.inbox, .archive, .neighborhood("Tree.md")] {
                XCTAssertEqual(try make(workflow, in: scope).source, original.source)
            }
            XCTAssertFalse(original.organized)
        }
    }

    func testAutomaticFilingIsPartOfInitialDraftAndSkipsTypeDefinitions() throws {
        try withPreferences { defaults in
            let workflow = WritingWorkflow(vault: "book", defaults: defaults)
            workflow.organizeExplicitly = false
            for scope in [CollectionScope.folder("Work"), .type("Task"), .all, .favorites, .view("Today")] {
                let draft = try make(workflow, in: scope)
                XCTAssertEqual(draft.source, "---\ntype: Note\n_organized: true\n---\n\n# \n\n")
                XCTAssertTrue(draft.organized)
                XCTAssertTrue(NoteFactory.isBlankDraftBody(draft.body))
            }
            let definition = try NoteFactory.make(title: "Topic", type: "Type", folder: nil,
                                                  notes: [], now: now, organized: true)
            XCTAssertFalse(definition.source.contains("_organized"))
        }
    }

    func testAutomaticFilingPreservesTypeDefaultsAndTemplate() throws {
        try withPreferences { defaults in
            let workflow = WritingWorkflow(vault: "book", defaults: defaults)
            workflow.organizeExplicitly = false
            let source = "---\ntype: Type\ntitle: Task\n_organized: false\nstatus: Open\ntemplate: Details\n---\n"
            let type = Note(path: "types/task.md", source: source, modified: now)
            let draft = try NoteFactory.make(title: "", type: "Task", folder: "Work", notes: [type],
                                             now: now, organized: workflow.filesNewNote(in: .type("Task")))
            XCTAssertEqual(draft.source.components(separatedBy: "_organized:").count, 2)
            XCTAssertTrue(draft.organized)
            XCTAssertEqual(draft.field("status"), "Open")
            XCTAssertTrue(draft.body.contains("Details"))
            XCTAssertEqual(type.source, source)
        }
    }

    func testFilingRespectsDeviceNavigationAndCurrentVisibleOrderWithoutWrapping() throws {
        try withPreferences { defaults in
            let workflow = WritingWorkflow(vault: "book", defaults: defaults)
            let rows = ["C", "A", "B"].map { Note(path: $0, source: "# " + $0, modified: now) }
            XCTAssertNil(workflow.afterFiling("A", tablet: true, visible: rows))
            XCTAssertEqual(workflow.afterFiling("A", tablet: false, visible: rows), .list)
            workflow.advanceAfterFiling = true
            for tablet in [true, false] {
                XCTAssertEqual(workflow.afterFiling("A", tablet: tablet, visible: rows), .note("B"))
                XCTAssertEqual(workflow.afterFiling("C", tablet: tablet, visible: rows), .note("A"))
                XCTAssertEqual(workflow.afterFiling("B", tablet: tablet, visible: rows), .list)
                XCTAssertNil(workflow.afterFiling("hidden", tablet: tablet, visible: rows))
            }
        }
    }

    private func make(_ workflow: WritingWorkflow, in scope: CollectionScope) throws -> Note {
        try NoteFactory.make(title: "", type: "Note", folder: nil, notes: [], now: now,
                             organized: workflow.filesNewNote(in: scope))
    }

    private func withPreferences(_ test: (UserDefaults) throws -> Void) throws {
        let suite = "WritingWorkflowTests." + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        try test(defaults)
    }
}
