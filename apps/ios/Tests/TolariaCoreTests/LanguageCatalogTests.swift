import XCTest

final class LanguageCatalogTests: XCTestCase {
    func testNativeBundleAdvertisesEveryShippedLanguageExactlyOnce() throws {
        let ios = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent()
        let root = ios.deletingLastPathComponent().deletingLastPathComponent()
        let folder = root.appendingPathComponent("src/lib/locales", isDirectory: true)
        let contents = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
        let names = contents.filter { $0.pathExtension == "json" }.map { $0.deletingPathExtension().lastPathComponent }
        let bytes = try Data(contentsOf: ios.appendingPathComponent("Info.plist"))
        let plist = try PropertyListSerialization.propertyList(from: bytes, format: nil)
        let info = try XCTUnwrap(plist as? [String: Any])
        let languages = try XCTUnwrap(info["CFBundleLocalizations"] as? [String])
        XCTAssertEqual(languages.first, "en")
        XCTAssertEqual(languages.sorted(), names.sorted())
        for preferred in languages {
            let match = Bundle.preferredLocalizations(from: languages, forPreferences: [preferred])
            XCTAssertEqual(match.first, preferred)
        }
    }
}
