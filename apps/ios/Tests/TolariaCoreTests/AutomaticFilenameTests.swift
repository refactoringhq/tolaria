import XCTest
@testable import TolariaCore

final class AutomaticFilenameTests: XCTestCase {
    let source = "Work/untitled-meeting-1705990000.md"

    func testUsesTheFirstBodyH1AndReservesOtherNoteNames() throws {
        let saved = note("---\ntitle: metadata\n---\n\n# **Café** Plan\n## More")
        let occupied = note("# Other", at: "Work/Café-plan.md")
        let library = Library(notes: [saved, occupied])
        let target = try XCTUnwrap(AutomaticFilename(saved))
        let move = target.move(in: library, vault: "first", unavailable: ["Work/café-plan-2.md"])
        XCTAssertEqual(move?.destination, "Work/café-plan-3.md")
        XCTAssertEqual(move?.note.source, saved.source)
        XCTAssertEqual(move?.vault, "first")
    }

    func testOnlyGeneratedMarkdownFilenamesAreEligible() {
        for name in ["untitled-2026.md", "untitled--1.md", "Notes/Idea.md", "untitled-project.md",
                     "untitled-note-123.txt", "untitled-note-.md", "Work/untitled-note-1a.md",
                     "Attachments/untitled-note-123.md"] {
            XCTAssertNil(AutomaticFilename(note("# Title", at: name)), name)
        }
        XCTAssertNotNil(AutomaticFilename(note("# Title", at: "untitled-note-123-2.md")))
    }

    func testRejectsFallbackTitlesFalseHeadingsAndCorruptDocuments() {
        for text in ["# \n", "---\ntitle: Title\n---\n", "## Subheading", "Preamble\n# Later",
                     "~~~\n# Example\n~~~", "---\nbroken\n# Heading", "# ***"] {
            XCTAssertNil(AutomaticFilename(note(text)), text)
        }
    }

    func testRefusesAChangedOrMissingSourceAndAnOverlongDestination() throws {
        let target = try XCTUnwrap(AutomaticFilename(note("# Trip")))
        XCTAssertNil(target.move(in: Library(notes: [note("# Trip\nMore")]), vault: "v"))
        XCTAssertNil(target.move(in: Library(notes: []), vault: "v"))
        let long = note("# " + String(repeating: "川", count: 100))
        let invalid = try XCTUnwrap(AutomaticFilename(long))
        XCTAssertNil(invalid.move(in: Library(notes: [long]), vault: "v"))
    }

    func testNoSecondRenameWhenTheHeadingChanges() throws {
        let saved = note("# Day One")
        let original = try XCTUnwrap(AutomaticFilename(saved))
        let moved = try XCTUnwrap(original.move(in: Library(notes: [saved]), vault: "v"))
        XCTAssertEqual(moved.destination, "Work/day-one.md")
        XCTAssertNil(AutomaticFilename(note("# Day Two", at: moved.destination)))
    }

    func testTitleSeparatorsAndNamesResemblingPlaceholders() throws {
        for (title, path) in [("Test_V1.0.0_Beta", "Work/test-v1-0-0-beta.md"),
                              ("Untitled 2026", "Work/untitled-2026.md"),
                              ("Untitled Note 123", "Work/untitled-note-123-note.md")] {
            let saved = note("# " + title)
            let request = try XCTUnwrap(AutomaticFilename(saved))
            let moved = try XCTUnwrap(request.move(in: Library(notes: [saved]), vault: "v"))
            XCTAssertEqual(moved.destination, path)
            XCTAssertNil(AutomaticFilename(note("# Later", at: moved.destination)))
        }
    }

    func testReloadWithOnlyANewTimestampCanUseTheLatestRevision() throws {
        let saved = note("# Test")
        let current = saved.revised(source: saved.source, modified: saved.modified.addingTimeInterval(30))
        let request = try XCTUnwrap(AutomaticFilename(saved))
        let move = request.move(in: Library(notes: [current]), vault: "v")
        XCTAssertEqual(move?.note.modified, current.modified)
    }

    func testExistingSettingsDefaultOnAndOptOutSurvivesRelaunch() throws {
        let previous = try JSONDecoder().decode(MobileSettings.self, from: Data("{}".utf8))
        XCTAssertTrue(previous.autoRename)
        var updated = previous
        updated.autoRename = false
        let saved = try JSONEncoder().encode(updated)
        XCTAssertFalse(try JSONDecoder().decode(MobileSettings.self, from: saved).autoRename)
        let events = TelemetryEvent.changes(from: previous, to: updated)
        XCTAssertEqual(events.map(\.values), [["setting": "autoRename"]])
        XCTAssertTrue(TelemetryEvent.noteAutoNamed.values.isEmpty)
    }

    func testAdoptingThePathPreservesRawChangesAndTheBodyBoundary() throws {
        let saved = "---\ncolor: blue\n---\n# Trip"
        var buffer = DraftBuffer(path: source, original: saved)
        buffer.text = "---\ncolor: red\n---\n# Trip"
        buffer.rebindBody()
        XCTAssertTrue(buffer.relocate(to: "Work/trip.md", expecting: saved))
        buffer.text = buffer.sourceForBody("# Trip\nMore")
        let write = try XCTUnwrap(buffer.prepare())
        XCTAssertEqual(write.path, "Work/trip.md")
        XCTAssertEqual(write.content, "---\ncolor: red\n---\n# Trip\nMore")
        XCTAssertEqual(write.expected, saved)
        XCTAssertFalse(buffer.relocate(to: "Work/other.md", expecting: saved))
        buffer.finish(write, success: false)
        XCTAssertFalse(buffer.relocate(to: "Work/other.md", expecting: saved))
    }

    func testRenameUndoSavesTheNextReplacementOnlyAtTheRestoredPath() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let saved = note("---\nkind: walk\n---\n# Harbor\nHarbor walk\n")
        try fixture.save(source, saved.source)
        let renamed = note(saved.source, at: "Work/harbor.md")
        _ = try await fixture.run(.move(from: saved.path, to: renamed.path))
        var buffer = DraftBuffer(path: renamed.path, original: renamed.source)
        let undo = try await fixture.operations.undo()
        XCTAssertEqual(undo.moved, [renamed.path: saved.path])
        XCTAssertTrue(buffer.followRename(from: renamed, to: saved))
        buffer.text = buffer.sourceForBody("# Harbor\nCoast walk\n")
        _ = try await fixture.disk.save(XCTUnwrap(buffer.prepare()))
        XCTAssertEqual(try fixture.bytes(saved.path), Data("---\nkind: walk\n---\n# Harbor\nCoast walk\n".utf8))
        XCTAssertFalse(fixture.exists(renamed.path))
    }

    func testRenameRejectsChangedBytesDifferentFoldersAndUnpublishedDrafts() {
        let original = note("# Café\n[[Plan]]")
        let renamed = note(original.source, at: "Work/trip.md")
        var buffer = DraftBuffer(path: original.path, original: original.source)
        let rewritten = note("# Café\n[[Roadmap]]", at: renamed.path)
        let decomposed = note("# Cafe\u{301}\n[[Plan]]", at: renamed.path)
        XCTAssertFalse(buffer.followRename(from: original, to: rewritten))
        XCTAssertFalse(buffer.followRename(from: original, to: decomposed))
        XCTAssertFalse(buffer.followRename(from: original, to: note(original.source, at: "Other/trip.md")))
        XCTAssertFalse(buffer.followRename(from: note(original.source, at: "Other.md"), to: renamed))
        buffer.text += "\nTyping"
        XCTAssertFalse(buffer.followRename(from: original, to: renamed))
        XCTAssertEqual(buffer.path, original.path)
        XCTAssertEqual(buffer.text, original.source + "\nTyping")
    }

    func testAutomaticMoveRewritesLinksAndRestoresOriginalBytesOnUndo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let saved = note("# Walk\nSee [[Work/untitled-meeting-1705990000#Trail|me]]\n")
        let reference = "See [[Work/untitled-meeting-1705990000|Map]]"
        try fixture.save(source, saved.source)
        try fixture.save("Map.md", reference)
        let request = try XCTUnwrap(AutomaticFilename(saved))
        let library = Library(notes: [saved])
        let move = try XCTUnwrap(request.move(in: library, vault: "first"))
        guard case .submit(let operation) = try move.plan(in: "first", library: library) else {
            return XCTFail("No rename")
        }
        let result = try await fixture.run(operation)
        XCTAssertEqual(result.moved[source], "Work/walk.md")
        XCTAssertEqual(try fixture.bytes("Work/walk.md"), Data("# Walk\nSee [[Work/walk#Trail|me]]\n".utf8))
        XCTAssertEqual(try fixture.bytes("Map.md"), Data("See [[Work/walk|Map]]".utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(source), Data(saved.source.utf8))
        XCTAssertEqual(try fixture.bytes("Map.md"), Data(reference.utf8))
    }

    func testInterruptedAutomaticMoveFinishesBeforeTheWaitingDraftWrites() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let saved = note("# Walk")
        try fixture.save(source, saved.source)
        try fixture.save("Map.md", "See [[Work/untitled-meeting-1705990000|Map]]")
        let request = try XCTUnwrap(AutomaticFilename(saved))
        let move = try XCTUnwrap(request.move(in: Library(notes: [saved]), vault: "first"))
        let interrupted = VaultOperations(root: fixture.root, home: fixture.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        let operation = VaultOperation.move(from: source, to: move.destination)
        var buffer = DraftBuffer(path: source, original: saved.source)
        buffer.text += "\nWhile moving"
        do {
            try await interrupted.perform(operation, expecting: fixture.disk.snapshot(), trackSubmission: true)
            return XCTFail("The move should have been interrupted")
        } catch is InterruptedSubmission {
            XCTAssertTrue(buffer.relocate(to: move.destination, expecting: saved.source))
        }
        let write = try XCTUnwrap(buffer.prepare())
        _ = try await fixture.disk.save(write)
        XCTAssertFalse(fixture.exists(source))
        XCTAssertEqual(try fixture.bytes("Work/walk.md"), Data(buffer.text.utf8))
        XCTAssertEqual(try fixture.bytes("Map.md"), Data("See [[Work/walk|Map]]".utf8))
    }

    private func note(_ text: String, at path: String? = nil) -> Note {
        Note(path: path ?? source, source: text, modified: Date(timeIntervalSince1970: 123))
    }
}
