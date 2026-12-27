import CryptoKit
import XCTest
@testable import TolariaCore

final class ReleaseCatalogTests: XCTestCase {
    let signer = Curve25519.Signing.PrivateKey()
    let now = Date(timeIntervalSince1970: 1_800_000_000)
    let target = "https://testflight.apple.com/join/7aPD4GAB"

    private var metadata: [String: Any] {
        ["CFBundleIdentifier": "md.tolaria.mobile", "CFBundleShortVersionString": "1.9.0",
         "CFBundleVersion": "91", "TolariaReleaseChannel": "alpha", "TolariaDistribution": "testflight",
         "TolariaUpdatePublicKey": signer.publicKey.rawRepresentation.base64EncodedString()]
    }

    private func signed(_ overrides: [String: Any] = [:]) throws -> Data {
        let fields: [String: Any] = [
            "app": "md.tolaria.mobile", "platform": "ios", "channel": "stable", "distribution": "testflight",
            "embeddedChannel": "stable",
            "runtime": "swift-1", "release": ["version": "1.10.0", "build": 1], "issued": 1_799_999_900,
            "expires": 1_800_000_300, "minimumOS": "17.0", "destination": target, "available": true
        ]
        let data = try JSONSerialization.data(withJSONObject: fields.merging(overrides) { _, value in value })
        return try JSONEncoder().encode(["payload": data, "signature": signer.signature(for: data)])
    }

    private func catalog(_ overrides: [String: Any] = [:]) throws -> ReleaseCatalog {
        try XCTUnwrap(ReleaseCatalog(info: metadata.merging(overrides) { _, value in value }, system: "18.6"))
    }

    func testDevelopmentAndIncompleteIdentitiesNeverCheck() {
        for (key, value) in ["CFBundleIdentifier": "md.tolaria.mobile.swift.preview411",
                             "TolariaReleaseChannel": "future", "TolariaDistribution": "debug",
                             "CFBundleShortVersionString": "1.0-beta", "CFBundleVersion": "0",
                             "TolariaUpdatePublicKey": "invalid"] {
            var info = metadata
            info[key] = value
            XCTAssertNil(ReleaseCatalog(info: info, system: "18.6"))
        }
    }

    func testSignedNumericUpgradeComparesBuildOnlyWithinTheSameVersion() throws {
        let client = try catalog()
        let next = try client.verify(signed(), for: .stable, at: now)
        XCTAssertEqual(next.release, ReleaseBuild(version: "1.10.0", build: 1))
        XCTAssertEqual(next.destination.absoluteString, target)
        XCTAssertTrue(next.eligible)
        let same = ["release": ["version": "1.9.0", "build": 91]]
        XCTAssertFalse(try client.verify(signed(same), for: .stable, at: now).eligible)
        let newer = ["release": ["version": "1.9.0", "build": 92]]
        XCTAssertTrue(try client.verify(signed(newer), for: .stable, at: now).eligible)
    }

    func testWrongSignatureOrWrongChannelCannotOfferAnUpdate() throws {
        let client = try catalog()
        let wrongKey = Curve25519.Signing.PrivateKey().publicKey.rawRepresentation.base64EncodedString()
        let other = try catalog(["TolariaUpdatePublicKey": wrongKey])
        let data = try signed()
        XCTAssertThrowsError(try other.verify(data, for: .stable, at: now))
        XCTAssertThrowsError(try client.verify(data, for: .alpha, at: now))
        XCTAssertThrowsError(try client.verify(Data(), for: .stable, at: now))
    }

    func testRejectsStaleRevokedUnrelatedAndIncompatibleBuilds() throws {
        let client = try catalog()
        let cases: [[String: Any]] = [
            ["available": false], ["expires": 1_800_000_000], ["issued": 1_800_000_010],
            ["app": "another.app"], ["platform": "android"], ["distribution": "store"],
            ["minimumOS": "18.6.1"], ["minimumOS": "17.x"], ["runtime": "expo"],
            ["destination": target + "?redirect=elsewhere"], ["destination": "https://tolaria.md"],
            ["release": ["version": "1.9", "build": 90]], ["release": ["version": "1.8.9", "build": 9999]],
            ["release": ["version": "1.9.1", "build": 10000]], ["release": ["version": "1.10.", "build": 1]]
        ]
        for fields in cases {
            let data = try signed(fields)
            XCTAssertThrowsError(try client.verify(data, for: .stable, at: now), String(describing: fields.keys))
        }
    }

    func testStoreNeedsTheExactAppListingConfiguredByTheInstalledBuild() throws {
        let client = try catalog(["TolariaDistribution": "store", "TolariaStoreID": "1234567890"])
        let url = "https://apps.apple.com/app/id1234567890"
        let data = try signed(["distribution": "store", "destination": url])
        XCTAssertEqual(try client.verify(data, for: .stable, at: now).destination.absoluteString, url)
        let wrong = try signed(["distribution": "store", "destination": url + "1"])
        XCTAssertThrowsError(try client.verify(wrong, for: .stable, at: now))
    }

    func testOSUpgradeDoesNotRequireTheServerToRepublish() throws {
        let data = try signed(["minimumOS": "18.6.1"])
        let client = try catalog()
        XCTAssertThrowsError(try client.verify(data, for: .stable, at: now)) { error in
            guard case ReleaseIssue.unavailable = error else { return XCTFail("Local incompatibility") }
        }
        let upgraded = try XCTUnwrap(ReleaseCatalog(info: metadata, system: "18.6.1"))
        XCTAssertTrue(try upgraded.verify(data, for: .stable, at: now).eligible)
    }

    func testStablePromotionRetainsTheTestedEmbeddedIdentity() throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let client = try catalog()
        let promoted = try signed(["embeddedChannel": "alpha"])
        let offered = try client.verify(promoted, for: .stable, at: now)
        client.recordHandoff(offered, for: .stable, defaults: defaults)
        let next = try catalog(["CFBundleShortVersionString": "1.10.0", "CFBundleVersion": "1"])
        XCTAssertEqual(next.reconcile(defaults: defaults), .installed)
        client.recordHandoff(offered, for: .stable, defaults: defaults)
        let other = try catalog(["TolariaReleaseChannel": "stable"])
        XCTAssertEqual(other.reconcile(defaults: defaults), .different)
    }

    func testOpeningAListingDoesNotProveInstallation() throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let client = try catalog()
        let offered = try client.verify(signed(), for: .stable, at: now)
        client.recordHandoff(offered, for: .stable, defaults: defaults)
        XCTAssertEqual(client.reconcile(defaults: defaults), .unchanged)
        let next = try catalog(["CFBundleShortVersionString": "1.10.0", "CFBundleVersion": "1",
                                "TolariaReleaseChannel": "stable"])
        XCTAssertEqual(next.reconcile(defaults: defaults), .installed)
        XCTAssertNil(next.reconcile(defaults: defaults))
        client.recordHandoff(offered, for: .stable, defaults: defaults)
        let other = try catalog(["CFBundleShortVersionString": "1.10.0", "CFBundleVersion": "1"])
        XCTAssertEqual(other.reconcile(defaults: defaults), .different)
    }

    func testFeedKeepsChecksOnTheReleaseOriginAndRejectsFailedResponses() throws {
        let client = try catalog()
        let url = try client.endpoint(.stable)
        XCTAssertEqual(url.absoluteString, "https://tolaria.md/ios/updates/v1/testflight/stable.json")
        let wrong = try client.endpoint(.alpha)
        let headers = ["Content-Type": "application/json"]
        func accepts(_ response: URL, code: Int, extra: [String: String] = [:]) -> Bool {
            let metadata = HTTPURLResponse(url: response, statusCode: code, httpVersion: nil,
                                           headerFields: headers.merging(extra) { _, value in value })
            return metadata.map { ReleaseCatalog.accepts($0, from: url) } ?? false
        }
        XCTAssertTrue(accepts(url, code: 200))
        XCTAssertFalse(accepts(wrong, code: 200))
        XCTAssertFalse(accepts(url, code: 302))
        XCTAssertFalse(accepts(url, code: 503))
        XCTAssertFalse(accepts(url, code: 200, extra: ["Content-Type": "text/html"]))
        XCTAssertFalse(accepts(url, code: 200, extra: ["Content-Length": "1048576"]))
    }
}
