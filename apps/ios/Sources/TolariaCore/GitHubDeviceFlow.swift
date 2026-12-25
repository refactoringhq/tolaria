import Foundation

protocol GitHubClock: Sendable {
    func now() async -> Date
    func sleep(seconds: TimeInterval) async throws
}

struct GitHubSystemClock: GitHubClock {
    func now() async -> Date { Date() }
    func sleep(seconds: TimeInterval) async throws { try await Task.sleep(for: .seconds(seconds)) }
}

struct GitHubDeviceCode: GitHubSensitive, Sendable {
    let userCode: String
    let verificationURL: URL
    let expiresAt: Date
    let id = UUID()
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
        var interval = code.interval
        var issued: IssuedToken?
        while try await nextPoll(code.expiresAt, interval: interval) {
            do {
                if issued == nil { issued = try await exchange(code) }
                if let issued { return try await identify(issued, provider: .app) }
            } catch PollError.slowDown {
                interval += 5
            } catch GitHubError.network {
                interval *= 2
            } catch GitHubError.timeout {
                interval *= 2
            }
        }
        throw GitHubError.expired
    }

    func refresh(_ session: GitHubSession) async throws -> GitHubSession {
        guard let refresh = session.refreshToken else { throw GitHubError.expired }
        let fields = [
            "client_id": session.needsReconnect ? Self.legacyID : clientID,
            "grant_type": "refresh_token",
            "refresh_token": refresh
        ]
        let token: GitHubGrant = try await api.post(.token, fields: fields)
        guard token.accessToken != nil else { throw GitHubError.expired }
        let issued = IssuedToken(grant: token, date: await clock.now())
        let renewed = try await identifyRenewal(issued, provider: session.provider ?? .oauth)
        guard renewed.userID == session.userID else { throw GitHubError.denied }
        return renewed
    }

    private struct IssuedToken: GitHubSensitive {
        let grant: GitHubGrant
        let date: Date
    }

    private enum PollError: Error { case slowDown }

    private func nextPoll(_ deadline: Date, interval: TimeInterval) async throws -> Bool {
        try Task.checkCancellation()
        let remaining = deadline.timeIntervalSince(await clock.now())
        guard remaining > 0 else { return false }
        try await clock.sleep(seconds: min(remaining, interval))
        try Task.checkCancellation()
        return await clock.now() < deadline
    }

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
