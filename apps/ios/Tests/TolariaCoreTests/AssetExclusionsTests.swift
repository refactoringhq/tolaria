import XCTest
@testable import TolariaCore

final class AssetExclusionsTests: XCTestCase {
    func testCommaSeparatedFragmentsAreLiteralAndIgnoreEmptyTokensAndCase() {
        let selection = AssetExclusions(" Travel/ , ,DRAFT , 2026.01,👩🏽‍💻, [old] ")
        for path in ["Travel/Proof.pdf", "Archive/TRAVEL/map.png", "report-Draft.svg", "2026.01.csv",
                     "Notes/👩🏽‍💻.txt", "Items/[old] file.jpg"] {
            XCTAssertTrue(selection.hides(path), path)
        }
        for path in ["Travel.pdf", "Trips/2026-01.csv", "Items/old file.jpg", "Report.pdf"] {
            XCTAssertFalse(selection.hides(path), path)
        }
        XCTAssertFalse(AssetExclusions(", \n , ").hides("Travel/Proof.pdf"))
    }

    func testVisibilityFiltersOnlyPermittedPathsAndKeepsDisplayOrder() {
        let selection = AssetExclusions("Travel/, notes")
        let all = ["B.pdf", "Folder.png", "Travel/A.pdf", "Notes.pdf", "A.pdf"]
        XCTAssertEqual(selection.visible(all) { $0.hasSuffix(".pdf") }, ["B.pdf", "A.pdf"])
        XCTAssertEqual(all.count, 5)
    }

    func testCancelKeepsSavedRulesAndResetIsScopedToTheSelectedVault() throws {
        let key = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: key))
        defer { defaults.removePersistentDomain(forName: key) }
        let before = AssetExclusions("Private, Old/")
        before.save(in: "A", defaults: defaults)
        AssetExclusions("Reports").save(in: "B", defaults: defaults)
        var draft = AssetExclusions.load(from: "A", defaults: defaults)
        XCTAssertEqual(draft, before)
        draft = AssetExclusions("")
        XCTAssertEqual(AssetExclusions.load(from: "A", defaults: defaults), before)
        draft.save(in: "A", defaults: defaults)
        XCTAssertEqual(AssetExclusions.load(from: "A", defaults: defaults).text, "")
        XCTAssertTrue(AssetExclusions.load(from: "B", defaults: defaults).hides("Reports/Budget.csv"))
    }
}
