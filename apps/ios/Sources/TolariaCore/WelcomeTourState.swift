import Foundation

enum WelcomeTourStep: Int, CaseIterable, Equatable, Sendable {
    case welcome, inbox, structure, vaults

    var next: Self? { Self(rawValue: rawValue + 1) }
    var isLast: Bool { next == nil }
}

enum WelcomeTourPolicy {
    static let storageKey = "tolaria.ios.welcomeTourCompleted.v1"

    static func shouldPresentOnLaunch(
        defaults: UserDefaults = .standard,
        environment: [String: String] = ProcessInfo.processInfo.environment
    ) -> Bool {
        if environment["TOLARIA_WELCOME_TOUR"] == "1" { return true }
        if environment["XCTestConfigurationFilePath"] != nil { return false }
        return !defaults.bool(forKey: storageKey)
    }

    static func markCompleted(defaults: UserDefaults = .standard) {
        defaults.set(true, forKey: storageKey)
    }
}
