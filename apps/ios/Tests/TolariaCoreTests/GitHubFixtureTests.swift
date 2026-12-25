import Foundation
import os
@testable import TolariaCore

enum Fixtures {
    static let code = """
    {"user_code":"TEST-CODE","device_code":"x+y&z","verification_uri":"https://github.com/login/device",
     "expires_in":60,"interval":1}
    """
    static let grant = #"{"access_token":"stub-access","refresh_token":"stub-refresh","expires_in":3600}"#
    static let identity = #"{"login":"sample","id":42}"#

    static func legacy(expiring: Bool = false) throws -> GitHubSession {
        let optional = expiring ? #","expiresAt":50000,"refreshToken":"stub-refresh""# : ""
        let data = Data((#"{"accessToken":"previous","userId":42,"login":"sample""# + optional + "}").utf8)
        return try GitHubSession.decode(data)
    }

    static func app() throws -> GitHubSession {
        let json = #"{"accessToken":"app","userId":42,"login":"sample","provider":"github-app"}"#
        return try GitHubSession.decode(Data(json.utf8))
    }

    static func body(_ request: URLRequest) -> String {
        String(data: request.httpBody ?? Data(), encoding: .utf8) ?? ""
    }

    static func repository(_ id: Int) -> String {
        let name = "org/note-\(id)"
        return """
        {"id":\(id),"full_name":"\(name)","clone_url":"https://github.com/\(name).git","private":true}
        """
    }
}

actor FixtureHTTP: GitHubTransport {
    enum Reply {
        case json(String)
        case status(Int)
        case offline
    }

    private var replies: [Reply]
    private(set) var sent = [URLRequest]()
    private var onStart: (@Sendable () async throws -> Void)?

    init(_ replies: [Reply]) { self.replies = replies }

    func interrupt(using operation: @escaping @Sendable () async throws -> Void) {
        onStart = operation
    }

    func send(_ request: URLRequest) async throws -> GitHubResponse {
        sent.append(request)
        if let action = onStart {
            onStart = nil
            try await action()
        }
        guard !replies.isEmpty else { throw GitHubError.request }
        switch replies.removeFirst() {
        case .json(let json): return GitHubResponse(status: 200, body: Data(json.utf8))
        case .status(let status): return GitHubResponse(status: status, body: Data())
        case .offline: throw URLError(.notConnectedToInternet)
        }
    }
}

actor FixtureClock: GitHubClock {
    private var date = Date(timeIntervalSince1970: 0)
    private(set) var waits = [TimeInterval]()

    func now() -> Date { date }

    func sleep(seconds: TimeInterval) async throws {
        try Task.checkCancellation()
        waits.append(seconds)
        date.addTimeInterval(seconds)
    }
}

struct FixtureStore: GitHubStorage {
    private let state: OSAllocatedUnfairLock<GitHubSession?>

    init(_ session: GitHubSession? = nil) {
        state = OSAllocatedUnfairLock(initialState: session)
    }

    func read() throws -> GitHubSession? { state.withLock { $0 } }
    func save(_ session: GitHubSession) throws { state.withLock { $0 = session } }
    func clear() throws { state.withLock { $0 = nil } }
}
