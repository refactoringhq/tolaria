import Foundation

extension ReleaseCatalog {
    private static let maximumLength = 16_384

    func endpoint(_ channel: MobileSettings.Channel) throws -> URL {
        let path = "https://tolaria.md/ios/updates/v1/\(distribution)/\(channel.rawValue).json"
        guard let url = URL(string: path) else { throw ReleaseIssue.invalid }
        return url
    }

    static func accepts(_ response: URLResponse, from origin: URL) -> Bool {
        guard let http = response as? HTTPURLResponse else { return false }
        return http.url == origin && http.statusCode == 200 && http.mimeType == "application/json"
            && http.expectedContentLength <= maximumLength
    }

    func fetch(_ channel: MobileSettings.Channel) async throws -> ReleaseOffer {
        let url = try endpoint(channel)
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCredentialStorage = nil
        configuration.httpCookieStorage = nil
        configuration.urlCache = nil
        configuration.timeoutIntervalForResource = 10
        let session = URLSession(configuration: configuration)
        defer { session.invalidateAndCancel() }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 8)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (bytes, response) = try await session.bytes(for: request, delegate: ReleaseRedirectPolicy())
        guard Self.accepts(response, from: url) else { throw ReleaseIssue.invalid }
        var payload = Data()
        for try await byte in bytes {
            guard payload.count < Self.maximumLength else { throw ReleaseIssue.invalid }
            payload.append(byte)
        }
        try Task.checkCancellation()
        return try verify(payload, for: channel, at: Date())
    }
}

private final class ReleaseRedirectPolicy: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
