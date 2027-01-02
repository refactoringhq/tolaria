import XCTest
@testable import TolariaCore

final class QuickFindTests: XCTestCase {
    private let term = "JuniperQuartz"
    private let revision = UUID()

    func testArchiveIsOptInAndSearchesNeitherActiveNotesNorFilesOrRecents() throws {
        let archived = make("Past/Meeting.md", title: term, archived: true)
        let active = make("Work/Active.md", title: term)
        let file = term + ".pdf"
        let library = Library(notes: [active, archived], assets: [file])
        var recent = SearchRecents()
        recent.remember(query: term, path: file)
        recent.remember(query: term, path: active.path)
        XCTAssertEqual(library.destinations("", recent: recent).map(\.path), [active.path, file])
        XCTAssertEqual(library.destinations("", recent: recent, archived: true).map(\.path), [archived.path])
        XCTAssertEqual(library.destinations(term, recent: recent).map(\.path), [active.path, file])
        XCTAssertEqual(library.destinations(term, recent: recent, archived: true).map(\.path), [archived.path])
        let facets = QuickOpenOptions(notes: library.notes, filters: [], archived: true)
        XCTAssertEqual(facets.paths, [archived.path])
        XCTAssertTrue(facets.choices.contains(.folder("Past")))
        XCTAssertFalse(facets.choices.contains(.folder("Work")))
    }

    func testBodyHitsFollowRankedMatchesAndUseMatchingTextWithoutYAML() throws {
        let exact = make("Title.md", title: term, body: term)
        let body = make("Body.md", body: "🐚 before JUNÍPERQUARTZ after 🐚")
        let archived = make("Past.md", archived: true, body: term)
        let library = Library(notes: [exact, body, archived])
        let search = request(term)
        let initial = try search.indexed(in: library)
        XCTAssertEqual(initial.matches.map(\.path), [exact.path])
        let complete = try initial.includingBodies(in: library)
        XCTAssertEqual(complete.matches.map(\.path), [exact.path, body.path])
        XCTAssertNil(complete.excerpts[exact.path])
        let excerpt = try XCTUnwrap(complete.excerpts[body.path])
        XCTAssertTrue(excerpt.contains("before JUNÍPERQUARTZ after"))
        XCTAssertLessThan(excerpt.count, 180)
        XCTAssertFalse(excerpt.contains("private"))
        let past = try request(term, archived: true).indexed(in: library).includingBodies(in: library)
        XCTAssertEqual(past.matches.map(\.path), [archived.path])
    }

    func testClosedAndUnclosedPrivateHeadersNeverContributeBodyResults() throws {
        let closed = make("Closed.md")
        let unclosed = Note(path: "Open.md", source: "---\nprivate: hiddenphrase\n", modified: .now)
        let revised = closed.revised(source: "---\nprivate: hiddenphrase\n", modified: .now)
        for notes in [[closed, unclosed], [revised]] {
            let library = Library(notes: notes)
            let initial = try request("hiddenphrase").indexed(in: library)
            XCTAssertTrue(try initial.includingBodies(in: library).matches.isEmpty)
        }
    }

    func testScopeAndLimitApplyBeforeScanningBodies() throws {
        let notes = (1...24).map { make("Body\($0).md", body: term) }
        let library = Library(notes: notes)
        let all = try request(term).indexed(in: library).includingBodies(in: library)
        XCTAssertEqual(all.matches.count, 16)
        let target = try XCTUnwrap(notes.last)
        let scoped = try request(term, paths: [target.path]).indexed(in: library).includingBodies(in: library)
        XCTAssertEqual(scoped.matches.map(\.path), [target.path])
        XCTAssertNotEqual(scoped.request, all.request)
        XCTAssertNotEqual(scoped.request, request(term, archived: true, paths: [target.path]))
    }

    func testCancelledScanNeverPublishesPartialResults() async throws {
        let library = Library(notes: [make("One.md", body: term)])
        let initial = try request(term).indexed(in: library)
        let scan = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            return try initial.includingBodies(in: library)
        }
        do {
            _ = try await scan.value
            XCTFail("Cancelled Quick Find request returned results")
        } catch is CancellationError {}
    }

    func testDesktopDelimitersKeepMetadataOutOfRowsLinksAndDeepMatches() throws {
        for newline in ["\n", "\r\n", "\r"] {
            let lines = ["\u{FEFF}--- \t", "public: ordinary", "private: JuniperQuartz", "owner: [[Secret]]",
                         "---\t ", "# Public", "Call [[Jo]]", "Seaside"]
            let source = lines.joined(separator: newline)
            let note = Note(path: "Plans.md", source: source, modified: .now)
            let library = Library(notes: [note])
            XCTAssertEqual(Array(note.source.utf8), Array(source.utf8))
            let expectedBody = lines.suffix(3).joined(separator: newline)
            XCTAssertEqual(Array(note.body.utf8), Array(expectedBody.utf8))
            XCTAssertTrue(note.canPreviewBody)
            XCTAssertEqual(note.title, "Public")
            XCTAssertEqual(note.snippet, "Call Jo")
            XCTAssertEqual(note.links, ["Jo"])
            XCTAssertEqual(NoteRowPreview(note: note, draft: note.body).snippet, "Call Jo")
            XCTAssertEqual(NoteRowPreview(note: note, draft: note.source).snippet, "Call Jo")
            let fresh = Note(path: "Draft.md", source: "# Draft", modified: .now)
            XCTAssertEqual(NoteRowPreview(note: fresh, draft: source).snippet, "Call Jo")
            for text in ["ordinary", term, "Secret"] {
                let result = try request(text).indexed(in: library).includingBodies(in: library)
                XCTAssertEqual(result.matches.map(\.path), [])
            }
            let found = try request("Seaside").indexed(in: library).includingBodies(in: library)
            XCTAssertEqual(found.matches.map(\.path), [note.path])
            XCTAssertFalse(found.excerpts[note.path]?.contains(term) == true)
        }
    }

    func testPaddedHeaderPreservesArchiveScopeAndExactDelimitersOnFavoriteEdit() throws {
        for newline in ["\n", "\r\n", "\r"] {
            let opening = "\u{FEFF}--- \t " + newline
            let closing = "---\t  " + newline
            let header = opening + "_archived: true" + newline + "private: JuniperQuartz" + newline
            let body = "# Itinerary" + newline + "Call Jo"
            let original = header + closing + body
            let note = Note(path: "Plans.md", source: original, modified: .now)
            let flagged = try note.setting("_favorite", to: "true")
            let expected = header + "_favorite: true" + newline + closing + body
            XCTAssertEqual(Array(flagged.utf8), Array(expected.utf8))
            let edited = note.revised(source: flagged, modified: .now)
            XCTAssertTrue(edited.favorite)
            XCTAssertTrue(edited.archived)
            XCTAssertEqual(Array(try edited.setting("_favorite", to: nil).utf8), Array(original.utf8))
            XCTAssertEqual(edited.replacingBody("Updated\ntext"), expected.replacingOccurrences(
                of: body, with: "Updated" + newline + "text"
            ))
            let library = Library(notes: [edited])
            let past = try request("Itinerary", archived: true).indexed(in: library)
            XCTAssertEqual(past.matches.map(\.path), [note.path])
            XCTAssertTrue(try request("Itinerary").indexed(in: library).matches.isEmpty)
            let hidden = try request(term, archived: true).indexed(in: library).includingBodies(in: library)
            XCTAssertTrue(hidden.matches.isEmpty)
        }
    }

    func testPaddedClosingDelimiterAtEndOfFileNeedsOneBreakBeforeNewBody() throws {
        let header = "--- \r\nstatus: draft\r\n--- \t"
        let note = Note(path: "Header.md", source: header, modified: .now)
        XCTAssertEqual(note.body, "")
        XCTAssertEqual(note.replacingBody("Body"), header + "\r\nBody")
        XCTAssertEqual(try note.setting("_favorite", to: "true"), "--- \r\nstatus: draft\r\n_favorite: true\r\n--- \t")
        XCTAssertEqual(MarkdownDocument("--- not a marker\nBody").body, "--- not a marker\nBody")
        XCTAssertEqual(MarkdownDocument(" --- \nBody").body, " --- \nBody")
    }

    func testExistingBareCarriageReturnsSurviveBodyEditsInMixedDocuments() {
        let header = "--- \nstatus: draft\n---\t\n"
        let note = Note(path: "Plans.md", source: header + "One\rTwo\n", modified: .now)
        XCTAssertEqual(note.replacingBody(note.body + "Three"), header + "One\rTwo\nThree")
    }

    func testBareCRClosingDelimiterCannotSwallowTheFirstBlankLine() {
        let header = "--- \nstatus: draft\n--- \r"
        let note = Note(path: "Plans.md", source: header + "Body", modified: .now)
        let changed = note.replacingBody("\nBody")
        XCTAssertEqual(MarkdownDocument(changed).body, "\nBody")
        XCTAssertEqual(Array(changed.utf8), Array((header + "\n\nBody").utf8))
        XCTAssertEqual(note.replacingBody("Plan"), header + "Plan")
    }

    func testFavoriteRoundTripKeepsNonstandardEmptyHeaderTokens() throws {
        for source in ["--- \t\n---\t \n# Plan", "---\r\n--- \t\r\n# Plan", "--- \r---\r# Plan",
                       "---\n---\r\n# Plan", "---\n---\t", "\u{FEFF}--- \n---\n"] {
            let note = Note(path: "Plans.md", source: source, modified: .now)
            let flagged = try note.setting("_favorite", to: "true")
            let edited = note.revised(source: flagged, modified: .now)
            XCTAssertTrue(edited.favorite)
            XCTAssertEqual(Array(try edited.setting("_favorite", to: nil).utf8), Array(source.utf8))
        }
    }

    func testDraftOnlyChecksForANewHeaderWhenTheNoteHasNone() {
        let body = "---\nIntro\n---\n# Later\nAfter"
        for header in ["--- \nstatus: draft\n---\n", "---\n---\n"] {
            let note = Note(path: "Plans.md", source: header + body, modified: .now)
            XCTAssertEqual(NoteRowPreview(note: note, draft: note.body).snippet, "Intro")
            XCTAssertEqual(NoteRowPreview(note: note, draft: "---\nNext").snippet, "Next")
        }
        let fresh = Note(path: "Fresh.md", source: "# Draft\nVisible", modified: .now)
        let raw = "--- \nprivate: JuniperQuartz\n# Private"
        XCTAssertEqual(NoteRowPreview(note: fresh, draft: raw).snippet, "Visible")
        XCTAssertEqual(NoteRowPreview(note: fresh, draft: raw + "\n---\nSafe").snippet, "Safe")
    }

    func testUnclosedPaddedHeaderCannotBePreviewedDuringEditing() throws {
        let source = "---   \nprivate: JuniperQuartz\n# Hidden"
        let note = Note(path: "Plans.md", source: source, modified: .now)
        XCTAssertFalse(note.canPreviewBody)
        XCTAssertTrue(note.invalidFrontmatter)
        XCTAssertThrowsError(try note.setting("_favorite", to: "true"))
        XCTAssertEqual(note.replacingBody("Body"), source)
        XCTAssertEqual(note.title, "Plans")
        XCTAssertEqual(note.snippet, "")
        XCTAssertEqual(NoteRowPreview(note: note, draft: source).snippet, "")
        let library = Library(notes: [note])
        XCTAssertTrue(try request(term).indexed(in: library).includingBodies(in: library).matches.isEmpty)
    }

    func testCancellationClearsPreviouslyCollectedFileMatches() async {
        let library = Library(notes: [make("Budget.md")], assets: ["Budget.pdf"])
        let query = QuickOpenQuery("budget")
        let files = library.fileSearch.matches(query)
        XCTAssertFalse(files.isEmpty)
        let scan = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            return library.ranked(query, files: files).map(\.path)
        }
        let paths = await scan.value
        XCTAssertEqual(paths, [])
    }

    func testPendingArrowsAndReturnWaitForTheRequestedResult() {
        let target = request(term)
        var keys = QuickFindNavigation()
        keys.select(1, for: target)
        keys.submit(target)
        XCTAssertNil(keys.resolve(target, count: 0, complete: false))
        XCTAssertNil(keys.resolve(target, count: 1, complete: false))
        XCTAssertEqual(keys.resolve(target, count: 2, complete: true), 1)
        XCTAssertNil(keys.resolve(target, count: 2, complete: true))
    }

    func testPendingReturnStaysBoundToQueryScopeAndRevisionAndClampsAfterLastResult() {
        let target = request(term)
        var keys = QuickFindNavigation()
        keys.select(3, for: target)
        keys.submit(target)
        XCTAssertNil(keys.resolve(request(term, archived: true), count: 8, complete: true))
        XCTAssertNil(keys.resolve(request("Earlier"), count: 8, complete: true))
        let replacement = QuickFindRequest(text: term, revision: UUID(), archived: false, paths: nil)
        XCTAssertNil(keys.resolve(replacement, count: 8, complete: true))
        XCTAssertEqual(keys.resolve(target, count: 2, complete: true), 1)
        keys.submit(target)
        keys.reset(for: replacement)
        XCTAssertNil(keys.resolve(target, count: 2, complete: true))
        XCTAssertNil(keys.cursor(for: replacement))
    }

    private func request(_ text: String, archived: Bool = false, paths: Set<String>? = nil) -> QuickFindRequest {
        QuickFindRequest(text: text, revision: revision, archived: archived, paths: paths)
    }

    private func make(_ path: String, title: String = "Sample", archived: Bool = false, body: String = "") -> Note {
        let metadata = "---\n_archived: \(archived)\nprivate: hiddenphrase\n---\n"
        let prose = "# \(title)\n" + String(repeating: "first paragraph ", count: 40) + "\n" + body
        return Note(path: path, source: metadata + prose, modified: .distantPast)
    }
}
