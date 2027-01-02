import XCTest
@testable import TolariaCore

final class SettingsSupportTests: XCTestCase {
    func testInstalledBuildOnlyUsesKnownMetadata() {
        let allowed = [
            "CFBundleShortVersionString": "1.2.3", "CFBundleVersion": "510",
            "TolariaReleaseChannel": "alpha", "TolariaDistribution": "testflight"
        ]
        let extras = ["vault": "Journal", "user": "person@example.test", "api_key": "private",
                      "TolariaFeed": "https://example.test", "path": "Journal/Private.md"]
        let build = SupportBuild(info: allowed.merging(extras) { _, rhs in rhs }, systemVersion: "18.6")
        XCTAssertEqual(build, SupportBuild(info: allowed, systemVersion: "18.6"))
        XCTAssertEqual(build.version, "1.2.3")
        XCTAssertEqual(build.number, "510")
        XCTAssertEqual(build.systemVersion, "18.6")
        XCTAssertEqual(build.channel, .alpha)
        XCTAssertEqual(build.distribution, .testflight)
    }

    func testUntrustedMetadataCannotEnterTheCopyPreview() {
        let info = [
            "CFBundleShortVersionString": "1.2.3\nprivate", "CFBundleVersion": "4/Journal",
            "TolariaReleaseChannel": "private", "TolariaDistribution": "user@example.test"
        ]
        let build = SupportBuild(info: info, systemVersion: "device name")
        XCTAssertNil(build.version)
        XCTAssertNil(build.number)
        XCTAssertNil(build.systemVersion)
        XCTAssertNil(build.channel)
        XCTAssertNil(build.distribution)
    }

    func testFeedbackExportsOnlyTheEnteredMarkdownWithoutAppendingDiagnostics() {
        let input = " # Test\r\n**Café** 👩🏽‍💻\n"
        XCTAssertEqual(FeedbackDraft.markdown(input), Data(input.utf8))
        XCTAssertNil(FeedbackDraft.markdown(" \r\n\t"))
        let full = String(repeating: "🏔️", count: 800)
        XCTAssertEqual(FeedbackDraft.markdown(full), Data(full.utf8))
        XCTAssertNil(FeedbackDraft.markdown(full + "x"))
    }
}
