import UIKit

extension ReleaseChecks {
    static func native() -> ReleaseChecks? {
        #if DEBUG && targetEnvironment(simulator)
        if rehearsing { return rehearsal() }
        #endif
        guard let catalog = ReleaseCatalog.installed else { return nil }
        return ReleaseChecks(defaults: .standard, distribution: catalog.distribution) { channel in
            try await catalog.fetch(channel)
        }
    }

    #if DEBUG && targetEnvironment(simulator)
    static let rehearsing = ProcessInfo.processInfo.environment["TOLARIA_RELEASE_SCENARIO"] == "interrupted"

    private static func rehearsal() -> ReleaseChecks {
        var requests = 0
        return ReleaseChecks(defaults: .standard, distribution: "rehearsal") { _ in
            requests += 1
            if requests == 2 { throw URLError(.notConnectedToInternet) }
            guard let url = URL(string: "https://testflight.apple.com/join/7aPD4GAB") else {
                throw ReleaseIssue.invalid
            }
            let now = Date()
            return ReleaseOffer(release: ReleaseBuild(version: "1.1.0", build: 5),
                                embeddedChannel: .alpha, destination: url,
                                eligible: true, issued: now, expires: now.addingTimeInterval(300))
        }
    }
    #endif
}
