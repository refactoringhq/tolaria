import Foundation

struct TelemetryBuild: Sendable {
    enum Family: String { case phone, tablet, unknown }
    let tags: [String: String]

    init(family: Family = .unknown, version: String = "", build: String = "",
         channel: String = "", distribution: String = "") {
        tags = [
            "app_surface": "mobile",
            "platform": "ios",
            "device_family": family.rawValue,
            "app_version": Self.version(version),
            "build_number": Self.version(build),
            "release_channel": channel == "stable" ? "stable" : "alpha",
            "distribution": ["store", "testflight"].contains(distribution) ? distribution : "internal"
        ]
    }

    private static func version(_ value: String) -> String {
        matches(value, #"^[0-9][0-9.a-z-]{0,39}\z"#) ? value : "unknown"
    }
}

struct TelemetryConfiguration: Sendable {
    let endpoint: URL?
    let dsn: String?
    let context: [String: String]
    private let key: String

    init(host: String = "", key: String = "", dsn: String = "", build: TelemetryBuild = TelemetryBuild()) {
        endpoint = Self.captureURL(host: host, key: key)
        self.key = endpoint == nil ? "" : key
        self.dsn = Self.publicDSN(dsn)
        context = build.tags
    }

    func request(_ event: TelemetryEvent, identity: UUID) -> URLRequest? {
        guard let endpoint else { return nil }
        var properties: [String: Any] = context.merging(event.values) { current, _ in current }
        properties["$geoip_disable"] = true
        properties["$process_person_profile"] = false
        let body: [String: Any] = ["event": event.name, "distinct_id": identity.uuidString,
                                   "properties": properties, "api_key": key]
        guard let payload = try? JSONSerialization.data(withJSONObject: body) else { return nil }
        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 5)
        request.httpMethod = "POST"
        request.httpBody = payload
        request.httpShouldHandleCookies = false
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        return request
    }

    private static func origin(_ raw: String) -> URLComponents? {
        guard let url = URLComponents(string: raw, encodingInvalidCharacters: false),
              url.scheme == "https", let host = url.host, !host.isEmpty,
              url.password == nil, url.query == nil, url.fragment == nil else { return nil }
        if let port = url.port, !(1...65535).contains(port) { return nil }
        return url
    }

    private static func captureURL(host: String, key: String) -> URL? {
        guard matches(key, #"^phc_[A-Za-z0-9_-]{1,128}\z"#),
              var parts = origin(host), parts.user == nil,
              ["", "/"].contains(parts.percentEncodedPath) else { return nil }
        parts.path = "/i/v0/e/"
        return parts.url
    }

    private static func publicDSN(_ dsn: String) -> String? {
        guard let url = origin(dsn), let key = url.percentEncodedUser,
              matches(key, #"^[A-Za-z0-9_-]{1,128}\z"#),
              matches(url.percentEncodedPath, #"^/[0-9]{1,24}\z"#) else { return nil }
        return dsn
    }
}

private func matches(_ text: String, _ pattern: String) -> Bool {
    text.range(of: pattern, options: .regularExpression) != nil
}
