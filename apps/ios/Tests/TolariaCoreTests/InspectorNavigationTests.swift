import XCTest
@testable import TolariaCore

final class InspectorNavigationTests: XCTestCase {
    let source = InspectorNavigation.Source(vault: "desk", editor: UUID(), collection: UUID())
    let note = Note(path: "Plans.md", source: "# Updated plans", modified: .distantPast)
    let navigation = InspectorNavigation()

    func testClosingNormallyDoesNotNavigate() {
        let library = Library(notes: [note])
        XCTAssertNil(navigation.dismissed(from: source, in: library))
    }

    func testDismissalFollowsTheCurrentTargetOnce() {
        navigation.request(.linked, path: note.path, from: source)
        let library = Library(notes: [note])
        let visit = navigation.dismissed(from: source, in: library)
        XCTAssertEqual(visit?.note, note)
        XCTAssertEqual(visit?.action, .linked)
        XCTAssertNil(navigation.dismissed(from: source, in: library))
    }

    func testSecondTapDuringDismissalDoesNotReplaceTheSelectedNeighborhood() {
        navigation.request(.neighborhood, path: note.path, from: source)
        navigation.request(.linked, path: "Other.md", from: source)
        let visit = navigation.dismissed(from: source, in: Library(notes: [note]))
        XCTAssertEqual(visit?.action, .neighborhood)
        XCTAssertEqual(visit?.note, note)
    }

    func testNewVaultEditorOrCollectionCancelsTheVisitPermanently() {
        let library = Library(notes: [note])
        let replacements: [InspectorNavigation.Source?] = [
            nil,
            .init(vault: "other", editor: source.editor, collection: source.collection),
            .init(vault: source.vault, editor: UUID(), collection: source.collection),
            .init(vault: source.vault, editor: source.editor, collection: UUID())
        ]
        for replacement in replacements {
            navigation.request(.linked, path: note.path, from: source)
            XCTAssertNil(navigation.dismissed(from: replacement, in: library))
            XCTAssertNil(navigation.dismissed(from: source, in: library))
        }
    }

    func testRemovedTargetCannotOpenLater() {
        navigation.request(.linked, path: note.path, from: source)
        XCTAssertNil(navigation.dismissed(from: source, in: Library(notes: [])))
        XCTAssertNil(navigation.dismissed(from: source, in: Library(notes: [note])))
    }
}
