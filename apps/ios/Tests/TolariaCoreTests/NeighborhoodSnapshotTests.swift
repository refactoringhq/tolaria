import XCTest
@testable import TolariaCore

final class NeighborhoodSnapshotTests: XCTestCase {
    let source = Note(path: "notes/source.md", source: "# Main", modified: .distantPast)
    let link = Note(path: "ref.md", source: "# Second\n[[desk/notes/source]]", modified: .distantPast)
    let revision = UUID()

    func testInspectorReadsOnlyInstancesAndInverseRelationships() throws {
        let type = Note(path: "type.md", source: "---\ntype: Type\nhas: '[[child]]'\n---\n# Project",
                        modified: .distantPast)
        let child = Note(path: "child.md", source: "---\ntype: Project\nbelongs_to: '[[desk/type]]'\n---\n# Child",
                         modified: .distantPast)
        let mention = Note(path: "mention.md", source: "# Mention\n[[Project]]", modified: .distantPast)
        let library = Library(notes: [type, child, mention])
        let list = NeighborhoodRequest(path: type.path, alias: "desk", revision: revision)
        let form = NeighborhoodRequest(path: type.path, alias: "desk", revision: revision, scope: .inspector)
        let full = try list.resolve(in: library)
        let visible = try form.resolve(in: library)
        XCTAssertEqual(full.matching(list)?.groups.map(\.kind), [.instances, .direct, .inverse, .backlinks])
        XCTAssertEqual(visible.matching(form)?.groups.map(\.kind), [.instances, .inverse])
        XCTAssertEqual(visible.matching(form)?.groups.map(\.notes), [[child], [child]])
        XCTAssertNil(visible.matching(list))
        XCTAssertNil(full.matching(form))
        let changed = NeighborhoodRequest(path: type.path, alias: "desk", revision: UUID(), scope: .inspector)
        XCTAssertNil(visible.matching(changed))
        let reduced = try changed.resolve(in: library.removing(child))
        XCTAssertEqual(reduced.matching(changed)?.notes, [type])
    }

    func testListAndInspectorStayWithTheirOriginalNoteAndAlias() throws {
        let library = Library(notes: [source, link])
        let target = NeighborhoodRequest(path: source.path, alias: "desk", revision: revision)
        let result = try target.resolve(in: library)
        XCTAssertEqual(result.matching(target)?.notes, [source, link])
        XCTAssertEqual(result.matching(target)?.references.flatMap(\.notes), [link])
        let otherNote = NeighborhoodRequest(path: link.path, alias: "desk", revision: revision)
        let renamed = NeighborhoodRequest(path: source.path, alias: "office", revision: revision)
        let updated = NeighborhoodRequest(path: source.path, alias: "desk", revision: UUID())
        XCTAssertNil(result.matching(otherNote))
        XCTAssertNil(result.matching(renamed))
        XCTAssertNil(result.matching(updated))
        XCTAssertEqual(try renamed.resolve(in: library).matching(renamed)?.notes, [source])
    }

    func testRemovedSourceDoesNotReturnStaleResults() throws {
        let target = NeighborhoodRequest(path: source.path, alias: nil, revision: revision)
        let result = try target.resolve(in: Library(notes: [link]))
        XCTAssertNil(result.matching(target))
    }
}
