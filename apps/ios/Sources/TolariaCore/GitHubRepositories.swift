import Foundation

struct GitHubRepository: Decodable, Identifiable, Hashable, Sendable {
    let id: Int
    let fullName: String
    let cloneURL: URL
    let isPrivate: Bool

    private enum CodingKeys: String, CodingKey {
        case id, fullName, cloneUrl
        case isPrivate = "private"
    }

    init(from decoder: Decoder) throws {
        let data = try decoder.container(keyedBy: CodingKeys.self)
        id = try data.decode(Int.self, forKey: .id)
        fullName = try data.decode(String.self, forKey: .fullName)
        isPrivate = try data.decode(Bool.self, forKey: .isPrivate)
        let raw = try data.decode(String.self, forKey: .cloneUrl)
        cloneURL = try Self.normalizedURL(raw)
        guard GitHubValidation.id(id), cloneURL.absoluteString == "https://github.com/" + fullName + ".git" else {
            throw GitHubError.invalidRepository
        }
    }

    func matches(_ query: String) -> Bool {
        let search = query.lowercased().split(whereSeparator: \.isWhitespace)
        let name = fullName.lowercased()
        return search.allSatisfy { name.contains($0) }
    }

    static func normalizedURL(_ raw: String) throws -> URL {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let pattern = #"^https://github\.com/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+/?$"#
        guard trimmed.range(of: pattern, options: .regularExpression) != nil else {
            throw GitHubError.invalidRepository
        }
        let parts = trimmed.split(separator: "/")
        let name = parts[3].hasSuffix(".git") ? parts[3].dropLast(4) : parts[3]
        guard Self.validComponent(parts[2]), Self.validComponent(name) else { throw GitHubError.invalidRepository }
        guard let url = URL(string: "https://github.com/\(parts[2])/\(name).git") else {
            throw GitHubError.invalidRepository
        }
        return url
    }

    private static func validComponent(_ name: Substring) -> Bool {
        !name.isEmpty && name != "." && name != ".."
    }
}

struct GitHubRepositories: Sendable {
    let api: GitHubAPI

    func list(for session: GitHubSession, page: Int) async throws -> [GitHubRepository] {
        guard page > 0, page <= Int.max / 100 else { throw GitHubError.request }
        let token = session.accessToken
        if session.needsReconnect { return try await api.get(.legacy(page), token: token) }
        let installations = try await collect(\.installations, token: token, endpoint: GitHubEndpoint.installations)
        var unique = [GitHubRepository]()
        var seen = Set<Int>()
        for installation in installations {
            guard GitHubValidation.id(installation.id) else { throw GitHubError.request }
            let repos = try await collect(\.repositories, token: token) { index in
                .repositories(installation: installation.id, page: index)
            }
            unique += repos.filter { seen.insert($0.id).inserted }
        }
        return Array(unique.dropFirst((page - 1) * 100).prefix(100))
    }

    private struct Installation: Decodable {
        let id: Int
    }

    private struct Page: Decodable {
        let totalCount: Int
        let installations: [Installation]?
        let repositories: [GitHubRepository]?
    }

    private func collect<Item>(
        _ field: KeyPath<Page, [Item]?>, token: String, endpoint: (Int) -> GitHubEndpoint
    ) async throws -> [Item] {
        var items = [Item]()
        var index = 1
        var total: Int?
        repeat {
            let response: Page = try await api.get(endpoint(index), token: token)
            guard response.totalCount >= 0, let batch = response[keyPath: field] else { throw GitHubError.request }
            let expected = min(total ?? response.totalCount, response.totalCount)
            guard !batch.isEmpty || items.count >= expected else { throw GitHubError.request }
            items += batch
            if items.count >= expected { return items }
            total = expected
            index += 1
        } while index <= 10_000
        throw GitHubError.request
    }
}
