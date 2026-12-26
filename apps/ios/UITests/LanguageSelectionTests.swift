import XCTest

/// Use a valid empty catalog so data such as a vault name never stands in for translated UI.
@MainActor
final class LanguageSelectionTests: XCTestCase {
    let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        let environment = ProcessInfo.processInfo.environment
        try XCTSkipUnless(environment["TOLARIA_LANGUAGE_FIXTURE"] == "empty", "Requires an empty QA catalog")
    }

    func testLanguagePrecedenceAndEnglishFallback() {
        check(["it-IT", "en"], region: "en_US", open: "Apri cartella locale")
        check(["hu-HU", "de-DE", "en"], region: "it_IT", open: "Lokalen Ordner öffnen")
        check(["en"], region: "it_IT", open: "Open local folder")
        check(["hu-HU"], region: "it_IT", open: "Open local folder")
    }

    func testRegionalAndScriptVariants() {
        check(["es-MX"], region: "en_US", open: "Abrir carpeta local", create: "Crear bóveda vacía")
        check(["es-ES"], region: "en_US", open: "Abrir carpeta local", create: "Crear almacén vacío")
        check(["zh-Hant-HK"], region: "en_US", open: "開啟本地資料夾")
        check(["zh-Hans"], region: "en_US", open: "打开本地文件夹")
    }

    private func check(_ languages: [String], region: String, open: String, create: String? = nil) {
        let preferences = languages.map { "\"\($0)\"" }.joined(separator: ",")
        app.launchArguments = ["-AppleLanguages", "(\(preferences))", "-AppleLocale", region]
        app.launch()
        XCTAssertTrue(app.buttons["vault.github"].firstMatch.waitForExistence(timeout: 20))
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = languages.joined(separator: " + ") + " with " + region
        image.lifetime = .keepAlways
        add(image)
        XCTAssertTrue(app.buttons[open].firstMatch.exists, preferences)
        if let create { XCTAssertTrue(app.buttons[create].firstMatch.exists, preferences) }
        app.terminate()
    }
}
