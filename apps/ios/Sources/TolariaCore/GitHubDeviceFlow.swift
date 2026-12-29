import Foundation
import Observation

protocol GitHubClock: Sendable {
    func now() async -> Date
    func sleep(seconds: TimeInterval) async throws
}

struct GitHubSystemClock: GitHubClock {
    func now() async -> Date { Date() }
    func sleep(seconds: TimeInterval) async throws { try await Task.sleep(for: .seconds(seconds)) }
}

/// Only interrupt the backoff. Never cancel an in-flight grant or start another exchange.
actor GitHubPollWait {
    private var sleeper: Task<Void, Error>?

    private var requested = false

    func resume() {
        if let sleeper { sleeper.cancel() } else { requested = true }
    }

    func wait(_ clock: any GitHubClock, until deadline: Date, minimum: TimeInterval,
              interval: TimeInterval) async throws -> Bool {
        try Task.checkCancellation()
        let start = await clock.now()
        let remaining = deadline.timeIntervalSince(start)
        guard remaining > 0 else { return false }
        let duration = min(remaining, requested ? minimum : interval)
        requested = false
        let delay = Task { try await clock.sleep(seconds: duration) }
        sleeper = delay
        defer { sleeper = nil }
        do {
            try await withTaskCancellationHandler {
                try await delay.value
            } onCancel: { delay.cancel() }
        } catch is CancellationError {
            try Task.checkCancellation()
            let earliest = min(deadline, start.addingTimeInterval(minimum))
            let rest = earliest.timeIntervalSince(await clock.now())
            if rest > 0 { try await clock.sleep(seconds: rest) }
        }
        try Task.checkCancellation()
        return await clock.now() < deadline
    }
}

/// Only presentation state crosses to the UI. The grant remains local to finish(_:).
@MainActor @Observable
final class GitHubPairingProgress {
    private(set) var approved = false
    private(set) var warning: String?

    nonisolated init() {}

    func update(approved: Bool, problem: GitHubError? = nil) {
        self.approved = approved
        warning = problem?.messageKey
    }
}

struct GitHubDeviceCode: GitHubSensitive, Sendable {
    let userCode: String
    let verificationURL: URL
    let expiresAt: Date
    let id = UUID()
    let polling = GitHubPollWait()
    let progress = GitHubPairingProgress()
    fileprivate let deviceCode: String
    fileprivate let interval: TimeInterval
}

private struct GitHubChallenge: Decodable, GitHubSensitive {
    let userCode: String
    let verificationUri: String
    let deviceCode: String
    let expiresIn: Int
    let interval: Int

    func validated(at start: Date) throws -> GitHubDeviceCode {
        guard verificationUri == "https://github.com/login/device", let url = URL(string: verificationUri) else {
            throw GitHubError.denied
        }
        guard GitHubValidation.token(deviceCode), GitHubValidation.token(userCode) else { throw GitHubError.denied }
        guard interval > 0, (1...86_400).contains(expiresIn) else { throw GitHubError.denied }
        return GitHubDeviceCode(
            userCode: userCode, verificationURL: url, expiresAt: start.addingTimeInterval(Double(expiresIn)),
            deviceCode: deviceCode, interval: max(5, TimeInterval(interval))
        )
    }
}

struct GitHubDeviceFlow: Sendable {
    // Public application identifiers from mobile's githubClientId.ts. Device
    // grants use no app secret. Legacy OAuth is only for existing sessions.
    private static let defaultID = "Iv23lik8DTFcmSSOl6Jn"
    private static let legacyID = "Ov23liNOTXRjy9MZr0Fy"
    private let clientID: String
    private let api: GitHubAPI
    let clock: any GitHubClock

    init(clientID: String?, api: GitHubAPI, clock: any GitHubClock) {
        let custom = clientID?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        self.clientID = custom.isEmpty ? Self.defaultID : custom
        self.api = api
        self.clock = clock
    }

    func begin() async throws -> GitHubDeviceCode {
        let now = await clock.now()
        let fields = ["client_id": clientID, "scope": "offline_access"]
        let challenge: GitHubChallenge = try await api.post(.device, fields: fields)
        return try challenge.validated(at: now)
    }

    func finish(_ code: GitHubDeviceCode) async throws -> GitHubSession {
        var minimum = code.interval
        var interval = minimum
        var issued: IssuedToken?
        while try await code.polling.wait(clock, until: code.expiresAt, minimum: minimum, interval: interval) {
            do {
                if issued == nil {
                    issued = try await exchange(code)
                    await code.progress.update(approved: issued != nil)
                }
                if let issued {
                    let session = try await identify(issued, provider: .app)
                    await code.progress.update(approved: true)
                    return session
                }
                interval = minimum
            } catch PollError.slowDown {
                await code.progress.update(approved: false)
                minimum += 5
                interval = minimum
            } catch let problem as GitHubError where problem == .network || problem == .timeout {
                await code.progress.update(approved: issued != nil, problem: problem)
                interval = max(minimum, min(interval * 2, 30))
            }
        }
        throw GitHubError.expired
    }

    func refresh(
        _ session: GitHubSession,
        onRotated: @Sendable (GitHubSession) async throws -> Void = { _ in }
    ) async throws -> GitHubSession {
        guard let refresh = session.refreshToken else { throw GitHubError.expired }
        let fields = [
            "client_id": session.needsReconnect ? Self.legacyID : clientID,
            "grant_type": "refresh_token",
            "refresh_token": refresh
        ]
        let token: GitHubGrant = try await api.post(.token, fields: fields)
        guard token.accessToken != nil else { throw GitHubError.expired }
        let issued = IssuedToken(grant: token, date: await clock.now())
        let provider = session.provider ?? .oauth
        do {
            let renewed = try await identifyRenewal(issued, provider: provider)
            guard renewed.userID == session.userID else { throw GitHubError.denied }
            return renewed
        } catch let error where isTransientRenewalError(error) {
            let identity = GitHubIdentity(login: session.login, id: session.userID)
            let fallback = try GitHubSession(grant: issued.grant, user: identity,
                                             provider: provider, issued: issued.date)
            try await onRotated(fallback)
            throw error
        }
    }

    private func isTransientRenewalError(_ error: Error) -> Bool {
        guard let failure = error as? GitHubError else { return false }
        return failure == .network || failure == .timeout
    }

    private struct IssuedToken: GitHubSensitive {
        let grant: GitHubGrant
        let date: Date
    }

    private enum PollError: Error { case slowDown }

    private func exchange(_ code: GitHubDeviceCode) async throws -> IssuedToken? {
        let fields = [
            "client_id": clientID, "device_code": code.deviceCode,
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code"
        ]
        let token: GitHubGrant = try await api.post(.token, fields: fields)
        if token.accessToken != nil { return IssuedToken(grant: token, date: await clock.now()) }
        switch token.error {
        case "authorization_pending": return nil
        case "slow_down": throw PollError.slowDown
        case "expired_token": throw GitHubError.expired
        default: throw GitHubError.denied
        }
    }

    private func identify(_ token: IssuedToken, provider: GitHubProvider) async throws -> GitHubSession {
        guard let access = token.grant.accessToken else { throw GitHubError.denied }
        let identity: GitHubIdentity = try await api.get(.identity, token: access)
        return try GitHubSession(grant: token.grant, user: identity, provider: provider, issued: token.date)
    }

    // The old refresh token may already be invalid. Retry only /user with the
    // issued access token after a transient failure, never repeat the grant.
    private func identifyRenewal(_ token: IssuedToken, provider: GitHubProvider) async throws -> GitHubSession {
        do {
            return try await identify(token, provider: provider)
        } catch GitHubError.network, GitHubError.timeout {
            try await clock.sleep(seconds: 5)
            return try await identify(token, provider: provider)
        }
    }
}
