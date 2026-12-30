import XCTest
@testable import TolariaCore

final class WelcomeTourTests: XCTestCase {
    func testStepProgressionReachesVaultsThenCompletes() {
        XCTAssertEqual(WelcomeTourStep.welcome.next, .inbox)
        XCTAssertEqual(WelcomeTourStep.inbox.next, .structure)
        XCTAssertEqual(WelcomeTourStep.structure.next, .vaults)
        XCTAssertNil(WelcomeTourStep.vaults.next)
        XCTAssertFalse(WelcomeTourStep.welcome.isLast)
        XCTAssertTrue(WelcomeTourStep.vaults.isLast)
    }

    func testLaunchPolicyRespectsCompletionAndTestOverrides() throws {
        let suite = "tolaria.tests.welcome.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }

        XCTAssertTrue(WelcomeTourPolicy.shouldPresentOnLaunch(defaults: defaults, environment: [:]))
        XCTAssertFalse(WelcomeTourPolicy.shouldPresentOnLaunch(
            defaults: defaults,
            environment: ["XCTestConfigurationFilePath": "/tmp/test.xctestconfiguration"]
        ))
        XCTAssertTrue(WelcomeTourPolicy.shouldPresentOnLaunch(
            defaults: defaults,
            environment: [
                "XCTestConfigurationFilePath": "/tmp/test.xctestconfiguration",
                "TOLARIA_WELCOME_TOUR": "1"
            ]
        ))

        WelcomeTourPolicy.markCompleted(defaults: defaults)
        XCTAssertFalse(WelcomeTourPolicy.shouldPresentOnLaunch(defaults: defaults, environment: [:]))
        XCTAssertTrue(WelcomeTourPolicy.shouldPresentOnLaunch(
            defaults: defaults,
            environment: ["TOLARIA_WELCOME_TOUR": "1"]
        ))
    }
}
