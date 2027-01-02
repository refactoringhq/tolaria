import XCTest
@testable import TolariaCore

final class WelcomeTourTests: XCTestCase {
    func testLessonsCanMoveBackAndFinishOnQuickFind() {
        XCTAssertEqual(WelcomeTourStep.welcome.next, .capture)
        XCTAssertEqual(WelcomeTourStep.capture.next, .connect)
        XCTAssertEqual(WelcomeTourStep.connect.previous, .capture)
        XCTAssertEqual(WelcomeTourStep.connect.next, .find)
        XCTAssertEqual(WelcomeTourStep.find.previous, .connect)
        XCTAssertNil(WelcomeTourStep.find.next)
        XCTAssertNil(WelcomeTourStep.capture.previous)
        XCTAssertTrue(WelcomeTourStep.find.isLast)
    }

    func testNoAutomaticTourForUpgradesOrExistingStarterVaults() throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        XCTAssertFalse(WelcomeTourPolicy.shouldPresentOnLaunch(
            freshInstall: false, defaults: defaults, environment: [:]
        ))
        let home = FileManager.default.temporaryDirectory.appending(path: suite)
        let documents = home.appending(path: "Documents")
        try FileManager.default.createDirectory(at: documents, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: home) }
        XCTAssertTrue(WelcomeTourPolicy.isNewWorkspace(home: home, legacyLabel: nil))
        XCTAssertFalse(WelcomeTourPolicy.isNewWorkspace(home: home, legacyLabel: "Old vault"))
        for path in ["Local Vaults", "Git Vaults", "Tolaria Vault", ".tolaria-mobile-config"] {
            let directory = documents.appending(path: path)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            XCTAssertFalse(WelcomeTourPolicy.isNewWorkspace(home: home, legacyLabel: nil), path)
            try FileManager.default.removeItem(at: directory)
        }
    }

    func testLaunchPolicyRespectsCompletionAndTestOverrides() throws {
        let suite = "tolaria.tests.welcome.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }

        XCTAssertTrue(WelcomeTourPolicy.shouldPresentOnLaunch(
            freshInstall: true, defaults: defaults, environment: [:]
        ))
        XCTAssertFalse(WelcomeTourPolicy.shouldPresentOnLaunch(
            freshInstall: true, defaults: defaults,
            environment: ["TOLARIA_WELCOME_TOUR": "0"]
        ))
        XCTAssertFalse(WelcomeTourPolicy.shouldPresentOnLaunch(
            freshInstall: true, defaults: defaults,
            environment: ["XCTestConfigurationFilePath": "/tmp/test.xctestconfiguration"]
        ))
        XCTAssertFalse(WelcomeTourPolicy.shouldPresentOnLaunch(
            freshInstall: true, defaults: defaults,
            environment: ["XCTestSessionIdentifier": "session-123"]
        ))
        XCTAssertFalse(WelcomeTourPolicy.shouldPresentOnLaunch(
            freshInstall: true, defaults: defaults,
            environment: ["DYLD_INSERT_LIBRARIES": "/usr/lib/libXCTTargetBootstrapInject.dylib"]
        ))
        XCTAssertTrue(WelcomeTourPolicy.shouldPresentOnLaunch(
            freshInstall: true, defaults: defaults,
            environment: [
                "XCTestSessionIdentifier": "session-123",
                "TOLARIA_WELCOME_TOUR": "1"
            ]
        ))

        WelcomeTourPolicy.markCompleted(defaults: defaults)
        XCTAssertFalse(WelcomeTourPolicy.shouldPresentOnLaunch(
            freshInstall: true, defaults: defaults, environment: [:]
        ))
        XCTAssertTrue(WelcomeTourPolicy.shouldPresentOnLaunch(
            freshInstall: true, defaults: defaults,
            environment: ["TOLARIA_WELCOME_TOUR": "1"]
        ))
    }
}
