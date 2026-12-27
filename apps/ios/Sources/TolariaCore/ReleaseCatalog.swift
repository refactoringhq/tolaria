import CryptoKit
import Foundation

struct ReleaseBuild: Codable, Equatable, Sendable {
    let version: String
    let build: Int

    var valid: Bool { (1...9999).contains(build) && Self.components(version) != nil }

    func compare(to other: ReleaseBuild) throws -> ComparisonResult {
        let versionOrder = try Self.compareVersions(version, other.version)
        if versionOrder != .orderedSame { return versionOrder }
        if build == other.build { return .orderedSame }
        return build < other.build ? .orderedAscending : .orderedDescending
    }

    static func compareVersions(_ lhs: String, _ rhs: String) throws -> ComparisonResult {
        guard let left = components(lhs), let right = components(rhs) else { throw ReleaseIssue.invalid }
        if left == right { return .orderedSame }
        return left.lexicographicallyPrecedes(right) ? .orderedAscending : .orderedDescending
    }

    private static func components(_ value: String) -> [Int]? {
        let parts = value.split(separator: ".", omittingEmptySubsequences: false)
        guard (1...3).contains(parts.count) else { return nil }
        let numbers = parts.compactMap { part -> Int? in
            guard let number = Int(part), number >= 0, String(number) == part else { return nil }
            return number
        }
        guard numbers.count == parts.count else { return nil }
        return numbers + Array(repeating: 0, count: 3 - numbers.count)
    }
}

enum ReleaseIssue: Error { case invalid, unavailable, withdrawn(Date) }

struct ReleaseOffer: Equatable, Sendable {
    let release: ReleaseBuild
    let embeddedChannel: MobileSettings.Channel
    let destination: URL
    let eligible: Bool
    let issued: Date
    let expires: Date
}

/// Only the release pipeline supplies a verification key. The feed cannot
/// select a new origin, trust anchor, app listing or invitation.
struct ReleaseCatalog: Sendable {
    static let installed: ReleaseCatalog? = {
        let version = ProcessInfo.processInfo.operatingSystemVersion
        let system = "\(version.majorVersion).\(version.minorVersion).\(version.patchVersion)"
        return ReleaseCatalog(info: Bundle.main.infoDictionary ?? [:], system: system)
    }()

    private struct Envelope: Decodable {
        let payload: Data
        let signature: Data
    }

    private struct Listing: Decodable {
        let app: String
        let platform: String
        let runtime: String
        let distribution: String
        let channel: MobileSettings.Channel
        let embeddedChannel: MobileSettings.Channel
        let release: ReleaseBuild
        let minimumOS: String
        let available: Bool
        let destination: String
        let issued: Date
        let expires: Date
    }

    private let verifier: Curve25519.Signing.PublicKey
    private let system: String
    private let destination: URL
    let installed: ReleaseBuild
    let running: MobileSettings.Channel
    let distribution: String

    init?(info: [String: Any], system: String) {
        func value(_ key: String) -> String { info[key] as? String ?? "" }
        distribution = value("TolariaDistribution")
        installed = ReleaseBuild(version: value("CFBundleShortVersionString"),
                                 build: Int(value("CFBundleVersion")) ?? 0)
        guard value("CFBundleIdentifier") == "md.tolaria.mobile", installed.valid,
              let channel = MobileSettings.Channel(rawValue: value("TolariaReleaseChannel")),
              let bytes = Data(base64Encoded: value("TolariaUpdatePublicKey")),
              let key = try? Curve25519.Signing.PublicKey(rawRepresentation: bytes),
              let target = Self.target(distribution, storeID: value("TolariaStoreID")) else { return nil }
        self.system = system
        running = channel
        verifier = key
        destination = target
    }

    private static func target(_ distribution: String, storeID: String) -> URL? {
        switch distribution {
        case "testflight": return URL(string: "https://testflight.apple.com/join/7aPD4GAB")
        case "store":
            guard let number = UInt64(storeID), number > 0, String(number) == storeID else { return nil }
            return URL(string: "https://apps.apple.com/app/id\(number)")
        default: return nil
        }
    }

    func verify(_ data: Data, for channel: MobileSettings.Channel, at now: Date) throws -> ReleaseOffer {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .secondsSince1970
        let envelope = try decoder.decode(Envelope.self, from: data)
        guard verifier.isValidSignature(envelope.signature, for: envelope.payload) else { throw ReleaseIssue.invalid }
        let item = try decoder.decode(Listing.self, from: envelope.payload)
        try validate(item, for: channel, at: now)
        let order = try item.release.compare(to: installed)
        guard order != .orderedAscending else { throw ReleaseIssue.invalid }
        return ReleaseOffer(release: item.release, embeddedChannel: item.embeddedChannel,
                            destination: destination, eligible: order == .orderedDescending,
                            issued: item.issued, expires: item.expires)
    }

    private func validate(_ item: Listing, for channel: MobileSettings.Channel, at now: Date) throws {
        guard item.app == "md.tolaria.mobile", item.platform == "ios", item.runtime == "swift-1",
              item.channel == channel, item.distribution == distribution,
              item.destination == destination.absoluteString, item.release.valid,
              item.issued <= now, now < item.expires, item.expires.timeIntervalSince(item.issued) <= 86400
        else { throw ReleaseIssue.invalid }
        guard item.available else { throw ReleaseIssue.withdrawn(item.issued) }
        guard try ReleaseBuild.compareVersions(system, item.minimumOS) != .orderedAscending else {
            throw ReleaseIssue.unavailable
        }
    }
}
