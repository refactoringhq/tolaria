import XCTest

@MainActor
final class VaultLinkTests: XCTestCase {
    let app = XCUIApplication()

    func testColdLaunchOpensTheRequestedNoteInTheRightVault() throws {
        continueAfterFailure = false
        let target = try destination()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        if app.state != .notRunning { app.terminate() }
        app.open(try XCTUnwrap(URL(string: target.link)))
        let editor = app.textViews["note-text"].firstMatch
        let shown = editor.waitForExistence(timeout: 20)
        capture("Linked editor")
        XCTAssertTrue(shown)
        XCTAssertTrue((editor.value as? String)?.contains(target.heading) == true)

        app.terminate()
        app.launch()
        XCTAssertTrue(app.buttons["library.more"].firstMatch.waitForExistence(timeout: 20))
        let vault = app.showVaultSidebar()
        XCTAssertTrue(vault.waitForExistence(timeout: 20))
        capture("Library on relaunch")
        XCTAssertTrue(vault.label.contains(target.vault))
    }

    private struct Destination {
        let link: String
        let heading: String
        let vault: String
    }

    private func destination() throws -> Destination {
        switch ProcessInfo.processInfo.environment["TOLARIA_LINK_FIXTURE"] {
        case "legacy":
            return Destination(link: "tolaria://tolaria-vault/Journal/Field%20notes.md",
                               heading: "Legacy field journal", vault: "Tolaria Vault")
        case "backup":
            return Destination(link: "tolaria://personal/Journal/Field%20notes.md",
                               heading: "Personal field journal", vault: "Home")
        case nil:
            return Destination(link: "tolaria://getting-started/tolaria-editor.md",
                               heading: "# Editor", vault: "Getting Started")
        default:
            throw CocoaError(.fileReadUnknown)
        }
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
