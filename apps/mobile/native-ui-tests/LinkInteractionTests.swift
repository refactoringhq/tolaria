import XCTest

final class LinkInteractionTests: XCTestCase {
  func testPhoneTapAndLongPressExternalLinkActions() {
    continueAfterFailure = false
    XCUIDevice.shared.orientation = .portrait

    let app = XCUIApplication(bundleIdentifier: "com.tolaria.mobile.dev")
    app.launchArguments = [
      "--tolaria-mobile-search",
      "?source=fixture&scenario=markdown-heavy&phoneState=editor"
        + "&editorMode=wysiwyg&qaRun=tol265-link-actions"
    ]
    app.launch()
    defer { app.terminate() }

    XCTAssertTrue(element(app, "editor-toolbar-title").waitForExistence(timeout: 30))
    let web = app.webViews.firstMatch
    XCTAssertTrue(web.waitForExistence(timeout: 10))
    let external = web.links["link"]
    XCTAssertTrue(external.waitForExistence(timeout: 10))
    external.tap()
    XCTAssertTrue(element(app, "editor-toolbar-title").exists)
    XCTAssertTrue(external.exists)
    external.press(forDuration: 1.2)

    XCTAssertTrue(app.buttons["Open"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.buttons["Edit link"].exists)
    XCTAssertTrue(app.buttons["Copy link"].exists)
    XCTAssertTrue(app.buttons["Share"].exists)
    attachScreenshot(named: "iphone-external-link-menu")
    app.buttons["Edit link"].tap()

    let linkSheet = element(app, "editor-wysiwyg-link-sheet")
    XCTAssertTrue(linkSheet.waitForExistence(timeout: 5))
    let textField = element(app, "editor-wysiwyg-link-label")
    let urlField = element(app, "editor-wysiwyg-link-url")
    XCTAssertTrue(textField.exists)
    XCTAssertTrue(urlField.exists)
    attachScreenshot(named: "iphone-edit-link-sheet")
    app.buttons["Cancel"].tap()

  }

  func testPhoneLongPressWikilinkActions() {
    continueAfterFailure = false
    XCUIDevice.shared.orientation = .portrait

    let app = XCUIApplication(bundleIdentifier: "com.tolaria.mobile.dev")
    app.launchArguments = [
      "--tolaria-mobile-search",
      "?source=fixture&scenario=markdown-heavy&phoneState=editor"
        + "&editorMode=wysiwyg&qaRun=tol265-phone-wikilink"
    ]
    app.launch()
    defer { app.terminate() }

    XCTAssertTrue(element(app, "editor-toolbar-title").waitForExistence(timeout: 30))
    let web = app.webViews.firstMatch
    XCTAssertTrue(web.waitForExistence(timeout: 10))
    let wikilink = web.links["Workflow Orchestration Essay"]
    XCTAssertTrue(wikilink.waitForExistence(timeout: 10))
    wikilink.tap()
    XCTAssertTrue(element(app, "editor-toolbar-title").exists)
    XCTAssertTrue(wikilink.exists)
    wikilink.press(forDuration: 1.2)

    XCTAssertTrue(app.buttons["Open note"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.buttons["Change target"].exists)
    XCTAssertTrue(app.buttons["Copy link"].exists)
    attachScreenshot(named: "iphone-wikilink-menu")
  }

  func testTabletLongPressLinkMenu() {
    continueAfterFailure = false
    XCUIDevice.shared.orientation = .landscapeLeft

    let app = XCUIApplication(bundleIdentifier: "com.tolaria.mobile.dev")
    app.launchArguments = [
      "--tolaria-mobile-search",
      "?source=fixture&scenario=markdown-heavy&phoneState=editor"
        + "&editorMode=wysiwyg&tabletPanels=all&qaRun=tol265-ipad-link-actions"
    ]
    app.launch()
    defer { app.terminate() }

    XCTAssertTrue(element(app, "editor-toolbar-title").waitForExistence(timeout: 30))
    let web = app.webViews.firstMatch
    XCTAssertTrue(web.waitForExistence(timeout: 10))
    let external = web.links["link"]
    XCTAssertTrue(external.waitForExistence(timeout: 10))
    external.tap()
    XCTAssertTrue(element(app, "editor-toolbar-title").exists)
    XCTAssertTrue(external.exists)
    external.press(forDuration: 1.2)

    XCTAssertTrue(app.buttons["Open"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.buttons["Edit link"].exists)
    XCTAssertTrue(app.buttons["Copy link"].exists)
    XCTAssertTrue(app.buttons["Share"].exists)
    attachScreenshot(named: "ipad-external-link-menu")
  }

  func testTabletLongPressWikilinkMenu() {
    continueAfterFailure = false
    XCUIDevice.shared.orientation = .landscapeLeft

    let app = XCUIApplication(bundleIdentifier: "com.tolaria.mobile.dev")
    app.launchArguments = [
      "--tolaria-mobile-search",
      "?source=fixture&scenario=markdown-heavy&phoneState=editor"
        + "&editorMode=wysiwyg&tabletPanels=all&qaRun=tol265-ipad-wikilink-actions"
    ]
    app.launch()
    defer { app.terminate() }

    XCTAssertTrue(element(app, "editor-toolbar-title").waitForExistence(timeout: 30))
    let web = app.webViews.firstMatch
    XCTAssertTrue(web.waitForExistence(timeout: 10))
    let wikilink = web.links["Workflow Orchestration Essay"]
    XCTAssertTrue(wikilink.waitForExistence(timeout: 10))
    wikilink.tap()
    XCTAssertTrue(element(app, "editor-toolbar-title").exists)
    XCTAssertTrue(wikilink.exists)
    wikilink.press(forDuration: 1.2)

    XCTAssertTrue(app.buttons["Open note"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.buttons["Change target"].exists)
    XCTAssertTrue(app.buttons["Copy link"].exists)
    attachScreenshot(named: "ipad-wikilink-menu")
  }

  private func element(_ app: XCUIApplication, _ identifier: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: identifier).firstMatch
  }

  private func attachScreenshot(named name: String) {
    let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }
}
