import XCTest

final class PhoneNoteSwipeTests: XCTestCase {
  override func setUp() {
    continueAfterFailure = false
    XCUIDevice.shared.orientation = .portrait
  }

  func testRowSwipeRevealsActionsWithoutOpeningSidebar() {
    let app = launchFixture()
    selectAllNotes(app)
    let row = element(app, "note-row-workflow-orchestration")
    XCTAssertTrue(row.waitForExistence(timeout: 30))
    drag(row, from: 0.75, to: 0.40)
    let archive = element(app, "note-swipe-archive-workflow-orchestration")
    XCTAssertTrue(archive.waitForExistence(timeout: 5))
    XCTAssertTrue(archive.isHittable)
    XCTAssertTrue(element(app, "note-swipe-delete-workflow-orchestration").isHittable)
    XCTAssertFalse(element(app, "phone-sidebar-screen").exists)
    let screenshot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    screenshot.name = "iphone-half-open-note-row-actions"
    screenshot.lifetime = .keepAlways
    add(screenshot)
  }

  func testFavoriteTogglesWithoutDismissingTheRow() {
    let app = launchFixture()
    selectAllNotes(app)
    let row = element(app, "note-row-workflow-orchestration")
    XCTAssertTrue(row.waitForExistence(timeout: 30))
    drag(row, from: 0.75, to: 0.40)
    let favorite = element(app, "note-swipe-favorite-workflow-orchestration")
    XCTAssertTrue(favorite.waitForExistence(timeout: 5))
    let initialLabel = favorite.label
    favorite.tap()
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    drag(row, from: 0.75, to: 0.40)
    let updatedFavorite = element(app, "note-swipe-favorite-workflow-orchestration")
    XCTAssertTrue(updatedFavorite.waitForExistence(timeout: 5))
    XCTAssertNotEqual(updatedFavorite.label, initialLabel)
    XCTAssertTrue(element(app, "note-swipe-delete-workflow-orchestration").isHittable)
    XCTAssertTrue(element(app, "note-swipe-archive-workflow-orchestration").isHittable)
  }

  private func launchFixture() -> XCUIApplication {
    let app = XCUIApplication(bundleIdentifier: "com.tolaria.mobile.dev")
    let search = "?source=fixture&phoneState=list&editorMode=wysiwyg&qaRun=phone-row-swipe-\(UUID().uuidString)"
    app.launchArguments = ["--tolaria-mobile-search", search]
    app.launchEnvironment["TOLARIA_MOBILE_SEARCH"] = search
    addTeardownBlock { app.terminate() }
    app.launch()
    return app
  }

  private func selectAllNotes(_ app: XCUIApplication) {
    let allNotes = element(app, "sidebar-item-all-notes")
    if !allNotes.isHittable { MobilePanelNavigation.openSidebar(app) }
    allNotes.tap()
  }

  private func drag(_ row: XCUIElement, from: Double, to destination: Double) {
    row.coordinate(withNormalizedOffset: CGVector(dx: from, dy: 0.5))
      .press(forDuration: 0.05, thenDragTo: row.coordinate(withNormalizedOffset: CGVector(dx: destination, dy: 0.5)))
  }

  private func element(_ app: XCUIApplication, _ identifier: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: identifier).firstMatch
  }

}
