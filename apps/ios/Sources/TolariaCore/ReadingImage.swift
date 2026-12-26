import Foundation

struct ReadingImage: Equatable, Sendable {
    let alt: String
    let target: String
    let link: String?
    var remote: RemotePicture? { RemotePicture(Self.destination(target)) }

    enum Action: Equatable {
        case follow(String)
        case file(AssetReference)
    }

    func action(local: AssetReference?) -> Action? {
        if let link { return .follow(link) }
        return local.map(Action.file)
    }

    func resolve(from path: String, assets: [String]) -> AssetReference? {
        guard let asset = AssetReference.resolve(target, from: path, assets: assets), asset.kind == .image else {
            return nil
        }
        return asset
    }

    static func destination(_ text: String) -> String {
        let trimmed = text.trimmingCharacters(in: .whitespaces)
        if trimmed.hasPrefix("<"), let end = trimmed.firstIndex(of: ">") {
            return String(trimmed[..<end].dropFirst())
        }
        let title = #"\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')$"#
        return trimmed.replacingOccurrences(of: title, with: "", options: .regularExpression)
    }
}

/// Parsing never fetches a remote URL. The reader offers this request only after an explicit tap.
struct RemotePicture: Equatable, Sendable {
    static let maximum = 8 * 1024 * 1024
    let url: URL
    let host: String

    init?(_ text: String) {
        guard var parts = URLComponents(string: text, encodingInvalidCharacters: false),
              parts.scheme?.lowercased() == "https", parts.user == nil, parts.password == nil,
              let domain = parts.host, !domain.isEmpty else { return nil }
        parts.fragment = nil
        guard let target = parts.url else { return nil }
        url = target
        host = domain
    }

    var request: URLRequest {
        var result = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 8)
        result.httpShouldHandleCookies = false
        result.setValue("image/png,image/jpeg,image/webp,image/gif,image/avif,image/heic", forHTTPHeaderField: "Accept")
        return result
    }

    func accepts(mime: String?, length: Int64) -> Bool {
        let formats = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/heic"]
        return length <= Self.maximum && formats.contains(mime?.lowercased() ?? "")
    }
}
