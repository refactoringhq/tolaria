import Foundation
import Security

protocol GitHubStorage: Sendable {
    func read() throws -> GitHubSession?
    func save(_ session: GitHubSession) throws
    func clear() throws
}

/// Match Expo SecureStore's default service, account bytes and signing access group.
/// Only access Tolaria's own GitHub session. No iCloud synchronization or backups.
struct GitHubKeychain: GitHubStorage {
    private static let current = "app:no-auth"
    private static let legacy = "app"

    static var attributes: [String: Any] {
        var item = query(service: current)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return item
    }

    private static func query(service: String) -> [String: Any] {
        let key = Data("tolaria.github.session.v1".utf8)
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: key,
            kSecAttrGeneric as String: key,
            kSecAttrService as String: service,
            kSecAttrSynchronizable as String: false
        ]
    }

    func read() throws -> GitHubSession? {
        try read(service: Self.current) ?? read(service: Self.legacy)
    }

    private func read(service: String) throws -> GitHubSession? {
        var query = Self.query(service: service)
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        query[kSecReturnData as String] = true
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = item as? Data else { throw GitHubError.credentials }
        return try GitHubSession.decode(data)
    }

    func save(_ session: GitHubSession) throws {
        guard let data = try? JSONEncoder().encode(session) else { throw GitHubError.credentials }
        _ = try GitHubSession.decode(data)
        let changes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        let query = Self.query(service: Self.current)
        let result = SecItemUpdate(query as CFDictionary, changes as CFDictionary)
        if result == errSecItemNotFound {
            var item = Self.attributes
            item[kSecValueData as String] = data
            guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { throw GitHubError.credentials }
        } else if result != errSecSuccess {
            throw GitHubError.credentials
        }
    }

    func clear() throws {
        // Remove the fallback first, so an interrupted sign-out cannot restore it.
        for service in [Self.legacy, Self.current] {
            let status = SecItemDelete(Self.query(service: service) as CFDictionary)
            guard status == errSecSuccess || status == errSecItemNotFound else { throw GitHubError.credentials }
        }
    }
}
