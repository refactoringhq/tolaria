import XCTest
@testable import TolariaCore

final class DraftLinkRecoveryTests: XCTestCase {
    private let editor = UUID()

    func testIndependentAutosaveRetiresAnEarlierFailureInTheSameEditor() throws {
        var recovery = DraftLinkRecovery()
        let link = try XCTUnwrap(NoteLink(vault: "desk", path: "Guide.md"))
        recovery.remember(link, for: editor)
        recovery.saved()
        XCTAssertNil(recovery.begin(retryFor: editor))
    }

    func testAnotherActionSupersedesTheLinkEvenWhenItsOwnSaveFails() throws {
        var recovery = DraftLinkRecovery()
        let link = try XCTUnwrap(NoteLink(vault: "desk", path: "Guide.md"))
        recovery.remember(link, for: editor)
        XCTAssertNil(recovery.begin(retryFor: nil))
        XCTAssertNil(recovery.begin(retryFor: editor))
        recovery.remember(link, for: editor)
        XCTAssertNil(recovery.begin(retryFor: UUID()))
        XCTAssertNil(recovery.begin(retryFor: editor))
    }

    func testNewSelectionDuringAFailedRetryClearsTheOlderDestination() throws {
        var recovery = DraftLinkRecovery()
        let link = try XCTUnwrap(NoteLink(vault: "desk", path: "Guide.md"))
        recovery.remember(link, for: editor)
        XCTAssertEqual(recovery.begin(retryFor: editor), link)
        recovery.finish(saveFailed: true, navigationPending: false)
        XCTAssertEqual(recovery.begin(retryFor: editor), link)
        recovery.finish(saveFailed: true, navigationPending: true)
        XCTAssertNil(recovery.begin(retryFor: editor))
    }

    func testOnlyTheExplicitRecoveryCarriesTheDestinationPastTheSuccessfulWrite() throws {
        var recovery = DraftLinkRecovery()
        let link = try XCTUnwrap(NoteLink(vault: "desk", path: "Guide.md"))
        recovery.remember(link, for: editor)
        XCTAssertEqual(recovery.begin(retryFor: editor), link)
        // The first retry failed again. Keep Both can still settle that same draft.
        let resuming = recovery.begin(retryFor: editor)
        recovery.saved()
        XCTAssertEqual(resuming, link)
        XCTAssertNil(recovery.begin(retryFor: editor))
    }
}
