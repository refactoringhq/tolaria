import XCTest

@MainActor
extension ViewSidebarTests {
    func testNewViewFollowsUnnumberedViewsAcrossRestart() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["TOLARIA_APPEND_FIXTURE"] == "1")
        try start()
        let newView = button("view.views/later.yml")
        XCTAssertFalse(newView.exists)
        XCTAssertLessThan(active.frame.midY, completed.frame.midY)
        capture("Original order")
        tap("view.create")
        let name = app.textFields["view.name"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 6))
        name.tap()
        name.typeText("Later")
        tap("view.save")
        XCTAssertTrue(name.waitForNonExistence(timeout: 7))
        XCTAssertTrue(newView.waitForExistence(timeout: 6))
        capture("After creation")
        let appended = completed.frame.midY < newView.frame.midY
        relaunch()
        sidebar()
        XCTAssertTrue(newView.waitForExistence(timeout: 6))
        capture("Reopened order")
        let persisted = completed.frame.midY < newView.frame.midY
        newView.tap()
        XCTAssertTrue(atlas.waitForExistence(timeout: 6))
        XCTAssertTrue(beach.exists)
        undo()
        relaunch()
        sidebar()
        XCTAssertFalse(newView.exists)
        XCTAssertLessThan(active.frame.midY, completed.frame.midY)
        capture("After undo")
        XCTAssertTrue(appended, "New views should appear after existing views")
        XCTAssertTrue(persisted, "The same order should survive a restart")
    }
}
