import XCTest

final class PhoneEditorHeaderTests: XCTestCase {
  func testPhoneHeaderActionsAndNavigation() {
    continueAfterFailure = false
    XCUIDevice.shared.orientation = .portrait
    let app = XCUIApplication(bundleIdentifier: "com.tolaria.mobile.dev")
    app.launchArguments = ["--tolaria-mobile-search", "?source=fixture&editorMode=wysiwyg&qaRun=phone-header"]
    app.launch()
    let row = element(app, "note-row-workflow-orchestration")
    XCTAssertTrue(row.waitForExistence(timeout: 30))
    row.tap()
    let header = element(app, "editor-toolbar")
    XCTAssertTrue(header.waitForExistence(timeout: 10))
    verifyPhoneHeader(app, header)
    verifyFavoriteMenu(app)
    verifyRawEditor(app)
    verifyProperties(app)
    verifyPhoneNavigation(app, row)
  }

  func testTabletHeaderRemainsUnchanged() {
    continueAfterFailure = false
    XCUIDevice.shared.orientation = .landscapeLeft
    let app = XCUIApplication(bundleIdentifier: "com.tolaria.mobile.dev")
    app.launchArguments = [
      "--tolaria-mobile-search",
      "?source=fixture&editorMode=wysiwyg&tabletPanels=all&qaRun=tablet-header"
    ]
    app.launch()
    let row = element(app, "note-row-workflow-orchestration")
    XCTAssertTrue(row.waitForExistence(timeout: 30))
    row.tap()
    let header = element(app, "editor-toolbar")
    XCTAssertTrue(header.waitForExistence(timeout: 30))
    XCTAssertTrue(element(app, "editor-toolbar-title").exists)
    for id in ["editor-favorite-action", "editor-source-action", "editor-more-action"] {
      XCTAssertTrue(element(app, id).isHittable, id)
    }
    XCTAssertFalse(element(app, "editor-note-list-action").exists)
    XCTAssertFalse(element(app, "editor-properties-action").exists)
    attachScreenshot(app, named: "ipad-header-unchanged")
  }

  private func element(_ app: XCUIApplication, _ id: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: id).firstMatch
  }

  private func verifyPhoneHeader(_ app: XCUIApplication, _ header: XCUIElement) {
    let noteList = element(app, "editor-note-list-action")
    let title = element(app, "editor-toolbar-title")
    let properties = element(app, "editor-properties-action")
    let more = element(app, "editor-more-action")
    XCTAssertFalse(element(app, "phone-top-bar").exists)
    XCTAssertEqual(app.descendants(matching: .any).matching(identifier: "editor-toolbar-title").count, 1)
    let buttons = [
      ("editor-note-list-action", noteList),
      ("editor-properties-action", properties),
      ("editor-more-action", more)
    ]
    for (id, button) in buttons {
      XCTAssertTrue(button.isHittable, id)
      XCTAssertTrue(header.frame.contains(button.frame), id)
    }
    XCTAssertTrue(title.isHittable)
    XCTAssertLessThan(noteList.frame.minX, title.frame.minX)
    XCTAssertLessThan(title.frame.minX, properties.frame.minX)
    XCTAssertLessThan(properties.frame.minX, more.frame.minX)
    XCTAssertFalse(element(app, "editor-toolbar-type-icon").exists)
    XCTAssertFalse(element(app, "editor-favorite-action").exists)
    XCTAssertFalse(element(app, "editor-source-action").exists)
    XCTAssertEqual(app.descendants(matching: .any).matching(identifier: "editor-more-action").count, 1)
    attachScreenshot(app, named: "iphone-header")
  }

  private func verifyFavoriteMenu(_ app: XCUIApplication) {
    let more = element(app, "editor-more-action")
    let favorite = element(app, "workspace-action-toggle-favorite")
    more.tap()
    if favorite.label == "Remove from Favorites" {
      favorite.tap()
      more.tap()
    }
    XCTAssertEqual(favorite.label, "Add to Favorites")
    favorite.tap()
    more.tap()
    XCTAssertEqual(favorite.label, "Remove from Favorites")
    attachScreenshot(app, named: "iphone-starred-menu")
    more.tap()
  }

  private func verifyRawEditor(_ app: XCUIApplication) {
    let more = element(app, "editor-more-action")
    let rawEditor = element(app, "workspace-action-toggle-raw-editor")
    more.tap()
    XCTAssertEqual(rawEditor.label, "Open the raw editor")
    rawEditor.tap()
    XCTAssertTrue(element(app, "editor-markdown-input").waitForExistence(timeout: 5))
    attachScreenshot(app, named: "iphone-raw-editor")
    more.tap()
    XCTAssertEqual(rawEditor.label, "Return to the editor")
    attachScreenshot(app, named: "iphone-raw-editor-active-menu")
    rawEditor.tap()
  }

  private func verifyProperties(_ app: XCUIApplication) {
    element(app, "editor-properties-action").tap()
    XCTAssertTrue(element(app, "phone-properties-screen").waitForExistence(timeout: 5))
    XCTAssertTrue(element(app, "property-row-type-label").waitForExistence(timeout: 5))
    attachScreenshot(app, named: "iphone-properties-type")
    MobilePanelNavigation.back(app)
    XCTAssertTrue(element(app, "phone-editor-screen").waitForExistence(timeout: 5))
  }

  private func verifyPhoneNavigation(_ app: XCUIApplication, _ row: XCUIElement) {
    let noteList = element(app, "editor-note-list-action")
    let inbox = element(app, "phone-note-list-screen")
    noteList.tap()
    XCTAssertTrue(inbox.waitForExistence(timeout: 5))
    attachScreenshot(app, named: "iphone-inbox")
    row.tap()
    XCTAssertTrue(element(app, "phone-editor-screen").waitForExistence(timeout: 5))
    MobilePanelNavigation.openProperties(app)
    XCTAssertTrue(element(app, "phone-properties-screen").waitForExistence(timeout: 5))
    MobilePanelNavigation.back(app)
    XCTAssertTrue(element(app, "phone-editor-screen").waitForExistence(timeout: 5))
    MobilePanelNavigation.back(app)
    XCTAssertTrue(inbox.waitForExistence(timeout: 5))
    XCTAssertTrue(row.waitForExistence(timeout: 5))
  }

  private func attachScreenshot(_ app: XCUIApplication, named name: String) {
    let attachment = XCTAttachment(screenshot: app.screenshot())
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }
}
