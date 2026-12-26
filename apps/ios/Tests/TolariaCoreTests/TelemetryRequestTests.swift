import XCTest
@testable import TolariaCore

final class TelemetryRequestTests: XCTestCase {
    func testInvalidOriginsAndAuthenticationLeaveServicesUnconfigured() {
        for host in [
            "", "relative", "http://usage.invalid", "https://a@usage.invalid",
            "https://usage.invalid/api", "https://usage.invalid?query", "https://usage.invalid/#fragment"
        ] {
            XCTAssertNil(TelemetryConfiguration(host: host, key: "phc_example").endpoint, host)
        }
        let host = "https://usage.invalid/"
        for key in ["", " ", "project secret", "phx_private", "$(MISSING)", "phc_test\n"] {
            XCTAssertNil(TelemetryConfiguration(host: host, key: key).endpoint)
        }
        for dsn in [
            "", "http://public@crash.invalid/42", "https://crash.invalid/42",
            "https://public:secret@crash.invalid/42", "https://public@crash.invalid/app/42",
            "https://public@crash.invalid/42?token", "https://public@crash.invalid/42#anchor",
            "https://public@crash.invalid/42\n", "https://public@crash.invalid/"
        ] {
            XCTAssertNil(TelemetryConfiguration(dsn: dsn).dsn, dsn)
        }
    }

    func testPostUsesPublicProjectKeyEphemeralIdentityAndOnlyAllowlistedProperties() throws {
        let config = TelemetryConfiguration(
            host: "https://usage.invalid/", key: "phc_example", dsn: "https://public@crash.invalid/42",
            build: TelemetryBuild(family: .tablet, version: "2026.12.3", build: "105",
                                  channel: "stable", distribution: "testflight")
        )
        XCTAssertEqual(config.dsn, "https://public@crash.invalid/42")
        let identity = UUID()
        let request = try XCTUnwrap(config.request(.swipe(.archive), identity: identity))
        XCTAssertEqual(request.url?.absoluteString, "https://usage.invalid/i/v0/e/")
        XCTAssertEqual(request.httpMethod, "POST")
        XCTAssertFalse(request.httpShouldHandleCookies)
        XCTAssertEqual(request.timeoutInterval, 5)
        XCTAssertEqual(request.value(forHTTPHeaderField: "Content-Type"), "application/json")
        let data = try XCTUnwrap(request.httpBody)
        let object = try JSONSerialization.jsonObject(with: data)
        let body = try XCTUnwrap(object as? [String: Any])
        XCTAssertEqual(Set(body.keys), ["event", "distinct_id", "properties", "api_key"])
        XCTAssertEqual(body["api_key"] as? String, "phc_example")
        XCTAssertEqual(body["distinct_id"] as? String, identity.uuidString)
        XCTAssertEqual(body["event"] as? String, "mobile_note_swipe_used")
        let properties = try XCTUnwrap(body["properties"] as? [String: Any])
        XCTAssertEqual(properties["$geoip_disable"] as? Bool, true)
        XCTAssertEqual(properties["$process_person_profile"] as? Bool, false)
        XCTAssertEqual(properties.compactMapValues { $0 as? String }, [
            "app_surface": "mobile", "platform": "ios", "device_family": "tablet", "app_version": "2026.12.3",
            "build_number": "105", "release_channel": "stable", "distribution": "testflight", "action": "archive"
        ])
        XCTAssertEqual(properties.count, 10)
    }

    func testMalformedMetadataCannotLeakIntoEitherTransport() {
        let configuration = TelemetryConfiguration(build: TelemetryBuild(
            family: .phone, version: "12\nsecret", build: "1/Private.md", channel: "local-user",
            distribution: "someone@example.invalid"
        ))
        XCTAssertEqual(configuration.context, [
            "app_surface": "mobile", "platform": "ios", "device_family": "phone", "app_version": "unknown",
            "build_number": "unknown", "release_channel": "alpha", "distribution": "internal"
        ])
    }

    func testNoCookiesCredentialsCacheOrLongRunningBackgroundTransfers() {
        let options = PostHogConnection.options()
        XCTAssertNil(options.urlCache)
        XCTAssertNil(options.httpCookieStorage)
        XCTAssertNil(options.urlCredentialStorage)
        XCTAssertFalse(options.httpShouldSetCookies)
        XCTAssertEqual(options.timeoutIntervalForResource, 5)
        XCTAssertEqual(options.timeoutIntervalForRequest, 5)
        XCTAssertNil(options.identifier)
    }
}
