import XCTest
@testable import TolariaCore

final class RelationshipTargetTests: XCTestCase {
    private let essay = """
    type: Type
    title: Essay
    aliases: [Writing]
    has: Milestone
    has_review: Reviewer
    mentors: "[[Team/Ada]]"
    """
    private let milestone = """
    type: Type
    title: Milestone
    Priority: High
    status: Planned
    owner_team: "[[Teams/Red]]"
    related_to: ["[[First]]", "[[Second]]"]
    template: |
      ## Outcome
    """

    func testSchemaCreatesTypedTargetInSourceFolderWithTemplateAndDefaults() throws {
        let source = note("Writing/Source.md", "type: Writing")
        let editor = make(source)
        XCTAssertEqual(editor.suggestions, ["has", "has_review", "mentors", "belongs_to", "related_to"])
        let change = try editor.creating("Launch Beta", for: "Has", now: .distantFuture)
        XCTAssertEqual(change.target.path, "Writing/launch-beta.md")
        XCTAssertEqual(change.target.type, "Milestone")
        XCTAssertEqual(change.target.status, "Planned")
        XCTAssertEqual(change.target.field("Priority"), "High")
        XCTAssertTrue(change.target.body.contains("## Outcome"))
        XCTAssertEqual(change.target.property("owner_team")?.isList, false)
        XCTAssertEqual(change.target.property("related_to")?.items, ["[[First]]", "[[Second]]"])
        let revised = Note(path: source.path, source: change.content, modified: .distantPast)
        XCTAssertEqual(revised.property("Has")?.items, ["[[Writing/launch-beta]]"])
        XCTAssertTrue(revised.property("Has")?.isList == true)
        XCTAssertEqual(revised.body, source.body)
    }

    func testUsesExplicitFolderAndDoesNotInterpretWikilinkDefaultsAsTypeNames() throws {
        let editor = make(note("Work/Source.md", "type: Essay"))
        let change = try editor.creating("Alice", for: "mentors", folder: "People", now: .distantPast)
        XCTAssertEqual(change.target.path, "People/alice.md")
        XCTAssertEqual(change.target.type, "Note")
        let reviewer = try editor.creating("Jo", for: "has review", folder: "", now: .distantPast)
        XCTAssertEqual(reviewer.target.path, "jo.md")
        XCTAssertEqual(reviewer.target.type, "Reviewer")
    }

    func testExplicitSelectionPreservesGapsAndOriginalKeyAndDeduplicatesByTarget() throws {
        let source = note("status.md", #"Reports To: ["[[Lab/Team/jules.md#Bio|J.]]", "", "[[missing]]", "[[AT]]"]"#)
        let jules = note("A/Team/jules.md", "title: Jules")
        let alice = note("B/alice.md", "title: Alice\naliases: [AT]")
        let other = note("B/jules.md", "title: Jules")
        let editor = make(source, [jules, other, alice])
        XCTAssertThrowsError(try editor.adding(jules, for: "Reports To"))
        XCTAssertThrowsError(try editor.adding(alice, for: "reports_to"))
        XCTAssertThrowsError(try editor.adding(source, for: "reports_to"))
        let updated = try source.setting("Reports To", to: editor.adding(other, for: "reports_to"))
        let field = Note(path: source.path, source: updated, modified: .distantPast).property("reports_to")
        XCTAssertEqual(field?.name, "Reports To")
        XCTAssertEqual(field?.items, ["[[Lab/Team/jules.md#Bio|J.]]", "", "[[missing]]", "[[AT]]", "[[B/jules]]"])
    }

    func testMissingTargetOnlyRewritesSelectedSlotWhenGeneratedSlugDiffers() throws {
        let source = note("A/Source.md", #"Has: ["[[missing]]", " ", "[[Lab/Work/New Task.md#Links|The task]]"]"#)
        let group = try XCTUnwrap(InspectorSnapshot(note: source).group(for: "has"))
        let change = try make(source).resolving(group, at: 1, now: .distantPast)
        XCTAssertEqual(change.target.path, "Work/new-task.md")
        XCTAssertEqual(change.target.title, "New Task")
        let revised = Note(path: source.path, source: change.content, modified: .distantPast)
        XCTAssertEqual(revised.property("has")?.items, ["[[missing]]", " ", "[[Lab/Work/new-task.md#Links|The task]]"])
        let stale = make(note(source.path, "Has: '[[missing]]'"))
        XCTAssertThrowsError(try stale.resolving(group, at: 1, now: .distantPast))
    }

    func testExistingResolvableSpellingIsPreservedByteForByte() throws {
        let source = note("A/Source.md", "Has: '[[Launch Beta#Intro|when]]' # retain")
        let group = try XCTUnwrap(InspectorSnapshot(note: source).group(for: "has"))
        let change = try make(source).resolving(group, at: 0, now: .distantPast)
        XCTAssertEqual(change.target.path, "A/launch-beta.md")
        XCTAssertEqual(change.content, source.source)
        XCTAssertThrowsError(try make(source, [change.target]).resolving(group, at: 0, now: .distantPast))
    }

    func testCreationChecksTheFilenameWhenTheExistingHeadingDiffers() throws {
        let source = note("A/Source.md", "type: Writing")
        let existing = note("A/launch-beta.md", "title: Other")
        let editor = make(source, [existing])
        XCTAssertEqual(editor.occupiedDestination("Launch Beta!", for: "Has")?.path, existing.path)
        XCTAssertNil(editor.occupiedDestination("B/Launch Beta!", for: "Has"))
        XCTAssertFalse(editor.canCreate("Launch Beta!", for: "Has"))
        XCTAssertFalse(editor.canCreate("A/Launch Beta!", for: "Has"))
        XCTAssertTrue(editor.canCreate("B/Launch Beta!", for: "Has"))
        let change = try editor.creating("Launch Beta!", for: "Has", folder: "B", now: .distantPast)
        XCTAssertEqual(change.target.path, "B/launch-beta.md")
    }

    func testTypeRelationshipUsesVaultRootEvenWhenTheSourceFolderHasTheSameFilename() throws {
        let source = note("Work/Source.md", "type: Index")
        let schema = note("Index.md", "type: Type\ntitle: Index\nhas: Type")
        let local = note("Work/harbor-light.md", "title: Other")
        let editor = make(source, [schema, local])
        let result = try editor.creating("Harbor Light", for: "has", now: .distantPast)
        XCTAssertEqual(result.target.path, "harbor-light.md")
        XCTAssertEqual(result.target.type, "Type")
        let root = note("harbor-light.md", "title: Another")
        let updated = make(source, [schema, local, root])
        XCTAssertEqual(updated.occupiedDestination("Harbor Light", for: "has")?.path, root.path)
        XCTAssertFalse(updated.canCreate("Harbor Light", for: "has"))
    }

    func testMissingRelationshipCanBeExplicitlyRedirectedWithoutLosingItsLabel() throws {
        let source = note("A/Source.md", #"Has: ["[[Launch Beta#Plan|Our goal]]"]"#)
        let existing = note("A/launch-beta.md", "title: Other")
        let editor = make(source, [existing])
        let group = try XCTUnwrap(editor.snapshot.group(for: "has"))
        let match = try XCTUnwrap(editor.replacementCandidate(for: group.links[0], key: group.key))
        XCTAssertEqual(match.path, existing.path)
        XCTAssertTrue(editor.selected(group.key).isEmpty)
        let linked = try editor.replacing(group, at: 0, with: match)
        XCTAssertTrue(linked.contains("[[A/launch-beta|Our goal]]"))
    }

    func testRejectsCollisionsMalformedTargetsAndMixedFieldsBeforePlanningAnyWrite() {
        let source = note("A/Source.md", "Has: [plain, '[[Keep]]']")
        let editor = make(source, [note("A/beta.md", "title: Other")])
        XCTAssertThrowsError(try editor.creating("Beta!", for: "Related To", now: .distantPast))
        XCTAssertThrowsError(try editor.creating("Alpha", for: "Has", now: .distantPast))
        for bad in ["", "/", "../target", "bad|alias", "[[broken", "bad\nname", "a#b", ".git/no"] {
            XCTAssertThrowsError(try editor.creating(bad, for: "has_review", now: .distantPast), bad)
        }
    }

    func testAmbiguityRequiresExplicitSelectionInsteadOfShadowingExistingNames() throws {
        let source = note("status.md", "Reports To: '[[Jules|lead]]'")
        let first = note("A/jules.md", "title: Jules")
        let second = note("B/jules.md", "title: Jules")
        let editor = make(source, [first, second])
        let group = try XCTUnwrap(editor.snapshot.group(for: "Reports To"))
        XCTAssertThrowsError(try editor.creating("Jules", for: "Has", now: .distantPast))
        XCTAssertThrowsError(try editor.resolving(group, at: 0, now: .distantPast))
        let chosen = try editor.adding(second, for: "Reports To")
        let updated = try source.setting("Reports To", to: chosen)
        let revised = Note(path: source.path, source: updated, modified: .distantPast)
        XCTAssertEqual(revised.property("Reports To")?.items, ["[[Jules|lead]]", "[[B/jules]]"])
    }

    func testBodyOnlyCreationRequiresTheOriginalLinkAndLeavesItsBytesAlone() throws {
        let source = Note(path: "Work/A.md", source: "See [[New Task#Todo|the task]].", modified: .distantPast)
        let link = try XCTUnwrap(InspectorLink("[[New Task#Todo|the task]]"))
        let change = try make(source).resolvingBodyLink(link, now: .distantPast)
        XCTAssertEqual(change.content, source.source)
        XCTAssertEqual(change.target.path, "Work/new-task.md")
        let stale = make(note(source.path, "title: Empty"))
        XCTAssertThrowsError(try stale.resolvingBodyLink(link, now: .distantPast))
    }

    func testReplacingOneOfSeveralLinksPreservesAliasesEmptySlotsAndOtherValues() throws {
        let source = note("A.md", "Reports To: ['[[First]]', '', '[[Old#Tasks| lead ]]', '[[Last]]']\ncount: 2")
        let target = note("B/jules.md", "title: Jules")
        let editor = make(source, [target, note("C/jules.md", "title: Jules")])
        let group = try XCTUnwrap(editor.snapshot.group(for: "Reports To"))
        let content = try editor.replacing(group, at: 1, with: target)
        let revised = Note(path: source.path, source: content, modified: .distantPast)
        XCTAssertEqual(revised.property(group.key)?.items, ["[[First]]", "", "[[B/jules| lead ]]", "[[Last]]"])
        XCTAssertTrue(revised.property(group.key)?.isList == true)
        XCTAssertEqual(revised.body, source.body)
        XCTAssertTrue(content.contains("\ncount: 2\n"))
    }

    func testReplacingOneLinkRetainsScalarOrSingletonList() throws {
        let target = note("Team/New.md", "title: New")
        for value in ["'[[Old]]'", "['[[Old]]']"] {
            let source = note("A.md", "team: " + value)
            let editor = make(source, [target])
            let group = try XCTUnwrap(editor.snapshot.group(for: "team"))
            let content = try editor.replacing(group, at: 0, with: target)
            let revised = Note(path: source.path, source: content, modified: .distantPast)
            XCTAssertEqual(revised.property("team")?.isList, value.hasPrefix("["))
            XCTAssertEqual(revised.property("team")?.items, ["[[Team/New]]"])
        }
    }

    func testReplacementRejectsStalePositionsAndInvalidOrRepeatedTargets() throws {
        let source = note("A.md", "team: ['[[Old]]', '[[Next]]']")
        let target = note("B.md", "title: New")
        let other = note("Next.md", "title: Next")
        let unsafe = note("Bad#Page.md", "title: Bad")
        let editor = make(source, [target, other, unsafe])
        let group = try XCTUnwrap(editor.snapshot.group(for: "team"))
        XCTAssertNil(editor.links.relationshipPath(to: unsafe))
        XCTAssertEqual(editor.links.relationshipPath(to: target), "B")
        for candidate in [source, other, unsafe, note("Missing.md", "title: Gone")] {
            XCTAssertThrowsError(try editor.replacing(group, at: 0, with: candidate))
        }
        XCTAssertThrowsError(try editor.replacing(group, at: 2, with: target))
        let changed = make(note(source.path, "team: ['[[Next]]', '[[Old]]']"), [target])
        XCTAssertThrowsError(try changed.replacing(group, at: 0, with: target))
    }

    private func note(_ path: String, _ yaml: String) -> Note {
        Note(path: path, source: "---\n\(yaml)\n---\n\nBody.\n", modified: .distantPast)
    }

    private func make(_ source: Note, _ extra: [Note] = []) -> RelationshipEditor {
        let notes = [source, note("Essay.md", essay), note("Milestone.md", milestone)] + extra
        let links = NeighborhoodLinks(library: Library(notes: notes), workspaceAlias: "Lab")
        return RelationshipEditor(source: source, links: links)
    }
}
