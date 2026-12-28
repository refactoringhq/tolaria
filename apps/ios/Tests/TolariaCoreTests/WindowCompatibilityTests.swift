import XCTest

final class WindowCompatibilityTests: XCTestCase {
    // The existing mobile client stores a named UIKit session. Validate the
    // declaration here and exercise real session reuse across app installs separately.
    func testAppRecognizesTheInstalledMobileWindow() throws {
        let ios = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent()
        let bytes = try Data(contentsOf: ios.appendingPathComponent("Info.plist"))
        let plist = try PropertyListSerialization.propertyList(from: bytes, format: nil)
        let info = try XCTUnwrap(plist as? [String: Any])
        let manifest = try XCTUnwrap(info["UIApplicationSceneManifest"] as? [String: Any])
        XCTAssertEqual(manifest["UIApplicationSupportsMultipleScenes"] as? Bool, false)
        let roles = try XCTUnwrap(manifest["UISceneConfigurations"] as? [String: [[String: String]]])
        let windows = try XCTUnwrap(roles["UIWindowSceneSessionRoleApplication"])
        XCTAssertEqual(windows.map { $0["UISceneConfigurationName"] }, ["Default Configuration"])
        let delegate = try XCTUnwrap(windows.first?["UISceneDelegateClassName"])
        XCTAssertEqual(delegate, "$(PRODUCT_MODULE_NAME).VaultWindowDelegate")
    }
}
