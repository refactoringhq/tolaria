import Foundation

struct GitHubResponse: GitHubSensitive, Sendable {
    let status: Int
    let body: Data
}

protocol GitHubTransport: Sendable {
    func send(_ request: URLRequest) async throws -> GitHubResponse
}

private final class GitHubRedirectPolicy: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

final class GitHubHTTP: GitHubTransport {
    private let session: URLSession

    init() {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.urlCredentialStorage = nil
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.timeoutIntervalForResource = 30
        session = URLSession(configuration: config, delegate: GitHubRedirectPolicy(), delegateQueue: nil)
    }

    deinit { session.invalidateAndCancel() }

    func send(_ request: URLRequest) async throws -> GitHubResponse {
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse, http.url == request.url else { throw GitHubError.request }
        return GitHubResponse(status: http.statusCode, body: data)
    }
}

enum GitHubEndpoint {
    case identity
    case installations(Int)
    case repositories(installation: Int, page: Int)
    case legacy(Int)

    var path: String {
        switch self {
        case .identity: "user"
        case .installations(let page): "user/installations?per_page=100&page=\(page)"
        case .repositories(let id, let page): "user/installations/\(id)/repositories?per_page=100&page=\(page)"
        case .legacy(let page): "user/repos?sort=updated&per_page=100&page=\(page)"
        }
    }
}

struct GitHubAPI: Sendable {
    enum Form: String {
        case device = "device/code"
        case token = "oauth/access_token"
    }

    let transport: any GitHubTransport

    func get<Item: Decodable>(_ endpoint: GitHubEndpoint, token: String) async throws -> Item {
        let request = try authorizedRequest(endpoint, token: token)
        return try await perform(request)
    }

    /// Returns nil only when GitHub explicitly denies or hides a resource (403/404).
    /// Outages (5xx), rate limits (429), 401 and transport errors still throw.
    func getAccessible<Item: Decodable>(_ endpoint: GitHubEndpoint, token: String) async throws -> Item? {
        let request = try authorizedRequest(endpoint, token: token)
        let response = try await sendResponse(request)
        if response.status == 403 || response.status == 404 { return nil }
        return try decodeResponse(response)
    }

    private func authorizedRequest(_ endpoint: GitHubEndpoint, token: String) throws -> URLRequest {
        guard GitHubValidation.token(token) else { throw GitHubError.denied }
        guard let url = URL(string: "https://api.github.com/" + endpoint.path) else { throw GitHubError.request }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        return request
    }

    func post<Item: Decodable>(_ form: Form, fields: [String: String]) async throws -> Item {
        guard let url = URL(string: "https://github.com/login/" + form.rawValue) else { throw GitHubError.request }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        let pairs = try fields.sorted(by: { $0.key < $1.key }).map { key, value in
            try key + "=" + Self.percentEncoded(value)
        }
        request.httpBody = Data(pairs.joined(separator: "&").utf8)
        return try await perform(request)
    }

    private static func percentEncoded(_ value: String) throws -> String {
        let safe = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))
        guard let result = value.addingPercentEncoding(withAllowedCharacters: safe) else { throw GitHubError.request }
        return result
    }

    private func perform<Item: Decodable>(_ request: URLRequest) async throws -> Item {
        let response = try await sendResponse(request)
        return try decodeResponse(response)
    }

    private func sendResponse(_ request: URLRequest) async throws -> GitHubResponse {
        try Task.checkCancellation()
        let response = try await send(request)
        try Task.checkCancellation()
        return response
    }

    private func decodeResponse<Item: Decodable>(_ response: GitHubResponse) throws -> Item {
        if response.status == 401 { throw GitHubError.expired }
        guard (200...299).contains(response.status) else { throw GitHubError.request }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        guard let item = try? decoder.decode(Item.self, from: response.body) else { throw GitHubError.request }
        return item
    }

    private func send(_ request: URLRequest) async throws -> GitHubResponse {
        do {
            return try await transport.send(request)
        } catch {
            try Task.checkCancellation()
            throw Self.sanitized(error)
        }
    }

    private static func sanitized(_ error: Error) -> Error {
        if error is CancellationError { return CancellationError() }
        if let safe = error as? GitHubError { return safe }
        if (error as? URLError)?.code == .timedOut { return GitHubError.timeout }
        return GitHubError.network
    }
}
