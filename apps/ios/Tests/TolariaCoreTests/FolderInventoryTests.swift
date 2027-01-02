import XCTest
@testable import TolariaCore

final class FolderInventoryTests: XCTestCase {
    private let index = FolderInventory(notes: ["Field/Maps/Stop.md", "Field notes/Keep.md", "Field/Archived.md"],
                                        assets: ["Field/Maps/Hidden.csv", "Field notes/Outside.png"],
                                        folders: ["Field", "Field/Maps", "Field/Empty", "Field notes", "Plans"])

    func testChangingTheParentSupportsNestedFoldersAndTheVaultRoot() {
        XCTAssertEqual(index.destination(parent: "Field/Maps", name: "2027"), "Field/Maps/2027")
        XCTAssertEqual(index.destination(parent: "", name: "Maps", moving: "Field/Maps"), "Maps")
        XCTAssertEqual(index.destination(parent: "Plans", name: "Field", moving: "Field"), "Plans/Field")
        XCTAssertNil(index.destination(parent: "", name: "Field", moving: "Field"))
    }

    func testMovingIntoTheSameFolderOrADescendantIsRejectedButSiblingsAreAllowed() {
        XCTAssertFalse(index.allows("Field", moving: "Field"))
        XCTAssertFalse(index.allows("Field/Maps", moving: "Field"))
        XCTAssertFalse(index.allows("Field/Maps", moving: "field"))
        XCTAssertTrue(index.allows("Field notes", moving: "Field"))
        XCTAssertNil(index.destination(parent: "Field/Empty", name: "Nested", moving: "Field"))
    }

    func testCollisionsAreScopedToTheNewParentAndIncludeFiles() {
        XCTAssertNil(index.destination(parent: "Field", name: "maps"))
        XCTAssertNil(index.destination(parent: "Field/Maps", name: "HIDDEN.csv"))
        XCTAssertNil(index.destination(parent: "Field/Maps", name: "Stop.md"))
        XCTAssertEqual(index.destination(parent: "Plans", name: "Maps"), "Plans/Maps")
    }

    func testAStaleSourceOrMissingParentCannotFallBackToTheVaultRoot() {
        XCTAssertNil(index.destination(parent: "Gone", name: "New"))
        XCTAssertNil(index.destination(parent: "Plans", name: "New", moving: "Gone"))
        XCTAssertNil(index.destination(parent: "", name: "../New"))
        XCTAssertNil(index.destination(parent: "", name: "node_modules", moving: "Field"))
        XCTAssertNil(index.destination(parent: "", name: ""))
    }

    func testImpactIncludesEmptySubfoldersArchivedNotesAndHiddenAssetsOnlyWithinTheSubtree() {
        let contents = index.contents(of: "Field")
        XCTAssertEqual(contents.notes.count, 2)
        XCTAssertEqual(contents.files.count, 1)
        XCTAssertEqual(contents.folders.count, 2)
        XCTAssertTrue(index.contents(of: "Field/Empty").notes.isEmpty)
    }

    func testReplacingAnEntryWithTheSameCountRequiresFreshConfirmation() {
        let old = FolderInventory(notes: ["Field/Before.md"], assets: [], folders: ["Field"])
        let new = FolderInventory(notes: ["Field/After.md"], assets: [], folders: ["Field"])
        XCTAssertNotEqual(old.contents(of: "Field"), new.contents(of: "Field"))
    }
}
