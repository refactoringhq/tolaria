import Foundation

enum WelcomeTourStep: Int, Hashable, Sendable {
    case welcome, capture, connect, find

    var next: Self? { Self(rawValue: rawValue + 1) }
    var previous: Self? { rawValue > 1 ? Self(rawValue: rawValue - 1) : nil }
    var isLast: Bool { next == nil }
}

enum WelcomeTourPolicy {
    static let storageKey = "tolaria.ios.welcomeTourCompleted.v1"

    static func isRunningTests(environment: [String: String]) -> Bool {
        if environment.keys.contains(where: { $0.hasPrefix("XCTest") || $0.hasPrefix("XCUI") }) {
            return true
        }
        if environment["XCODE_RUNNING_FOR_PREVIEWS"] == "1" { return true }
        return (environment["DYLD_INSERT_LIBRARIES"] ?? "").contains("XCT")
    }

    /// Check before the starter installer runs. An existing starter vault can
    /// already hold someone's notes, even when no native tour flag exists.
    static func isNewWorkspace(home: URL, legacyLabel: String?) -> Bool {
        let documents = home.appending(path: "Documents", directoryHint: .isDirectory)
        guard legacyLabel == nil, let entries = try? FileManager.default.contentsOfDirectory(atPath: documents.path)
        else { return false }
        let existing: Set<String> = ["Local Vaults", "Git Vaults", "Tolaria Vault", ".tolaria-mobile-config"]
        return existing.isDisjoint(with: entries)
    }

    static func shouldPresentOnLaunch(
        freshInstall: Bool,
        defaults: UserDefaults = .standard,
        environment: [String: String] = ProcessInfo.processInfo.environment
    ) -> Bool {
        if environment["TOLARIA_WELCOME_TOUR"] == "1" { return true }
        if environment["TOLARIA_WELCOME_TOUR"] == "0" { return false }
        if isRunningTests(environment: environment) { return false }
        return freshInstall && !defaults.bool(forKey: storageKey)
    }

    static func markCompleted(defaults: UserDefaults = .standard) {
        defaults.set(true, forKey: storageKey)
    }
}
