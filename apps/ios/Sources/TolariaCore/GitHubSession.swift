import Foundation

enum GitHubError: Error, Sendable {
    case denied, expired, network, timeout, credentials, request, invalidRepository

    var messageKey: String {
        switch self {
        case .denied, .expired: "mobile.vaults.authFailed"
        case .network: "mobile.vaults.networkFailed"
        case .timeout: "mobile.vaults.requestTimeout"
        case .credentials: "mobile.vaults.credentialFailed"
        case .request, .invalidRepository: "mobile.vaults.requestFailed"
        }
    }
}

enum GitHubProvider: String, Codable, Sendable {
    case app = "github-app"
    case oauth
}

protocol GitHubSensitive: CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {}

extension GitHubSensitive {
    var description: String { "<redacted>" }
    var debugDescription: String { description }
    var customMirror: Mirror { Mirror(self, children: [:]) }
}

enum GitHubValidation {
    static func token(_ text: String) -> Bool {
        !text.isEmpty && text.utf8.allSatisfy { (33...126).contains($0) }
    }

    static func id(_ value: Int) -> Bool { (1...9_007_199_254_740_991).contains(value) }
}

struct GitHubIdentity: Decodable, Sendable {
    let login: String
    let id: Int
}

struct GitHubGrant: Decodable, GitHubSensitive, Sendable {
    let accessToken: String?
    let refreshToken: String?
    let expiresIn: Int?
    let error: String?
}

/// Matches the deployed mobile JSON, including epoch milliseconds and userId.
struct GitHubSession: Codable, GitHubSensitive, Sendable {
    let accessToken: String
    let refreshToken: String?
    let expiresAt: Double?
    let login: String
    let userID: Int
    let provider: GitHubProvider?

    private enum CodingKeys: String, CodingKey {
        case accessToken, refreshToken, expiresAt, login, provider
        case userID = "userId"
    }

    var needsReconnect: Bool { provider != .app }

    init(grant: GitHubGrant, user: GitHubIdentity, provider: GitHubProvider, issued: Date) throws {
        guard let token = grant.accessToken else { throw GitHubError.denied }
        accessToken = token
        refreshToken = grant.refreshToken
        login = user.login
        userID = user.id
        self.provider = provider
        expiresAt = grant.expiresIn.map { (issued.timeIntervalSince1970 + Double($0)) * 1000 }
        guard valid, (grant.expiresIn ?? 1) > 0 else { throw GitHubError.denied }
    }

    static func decode(_ data: Data) throws -> Self {
        guard let item = try? JSONDecoder().decode(Self.self, from: data), item.valid else {
            throw GitHubError.credentials
        }
        return item
    }

    func needsRefresh(at now: Date) -> Bool {
        guard let expiresAt else { return false }
        return expiresAt <= now.addingTimeInterval(60).timeIntervalSince1970 * 1000
    }

    private var valid: Bool {
        guard GitHubValidation.token(accessToken), GitHubValidation.token(login) else { return false }
        guard GitHubValidation.id(userID), expiresAt?.isFinite != false else { return false }
        return refreshToken.map(GitHubValidation.token) ?? true
    }
}
