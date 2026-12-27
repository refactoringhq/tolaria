import XCTest
@testable import TolariaCore

@MainActor
final class ReleaseChecksTests: XCTestCase {
    final class Source {
        var clock = Date(timeIntervalSince1970: 1_800_000_000)
        var requests: [MobileSettings.Channel] = []
        var build = 5
        var failure: Error?
        let started = XCTestExpectation(description: "Fetch paused")
        var pauseNext = false
        var waiting: CheckedContinuation<Void, Never>?

        func fetch(_ channel: MobileSettings.Channel) async throws -> ReleaseOffer {
            if pauseNext {
                pauseNext = false
                await withCheckedContinuation {
                    waiting = $0
                    started.fulfill()
                }
            }
            requests.append(channel)
            if let failure { throw failure }
            let url = try XCTUnwrap(URL(string: "https://testflight.apple.com/join/7aPD4GAB"))
            return ReleaseOffer(release: ReleaseBuild(version: "2.0", build: build),
                                embeddedChannel: .alpha, destination: url,
                                eligible: true, issued: clock, expires: clock.addingTimeInterval(180))
        }
    }

    private func checks(_ source: Source, defaults: UserDefaults) -> ReleaseChecks {
        ReleaseChecks(defaults: defaults, distribution: "testflight", clock: { source.clock }, fetch: source.fetch)
    }

    func testFailedCheckDropsTheOfferWithoutLosingLastSuccessAcrossLaunches() async throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let source = Source()
        let model = checks(source, defaults: defaults)
        let first = source.clock
        await model.resume(.stable)
        XCTAssertEqual(model.offer?.release.build, 5)
        source.clock.addTimeInterval(10)
        await model.resume(.stable)
        XCTAssertEqual(source.requests, [.stable])
        source.failure = URLError(.notConnectedToInternet)
        await model.refresh(.stable)
        XCTAssertNil(model.offer)
        XCTAssertEqual(model.phase, .offline)
        XCTAssertEqual(model.lastSuccess, first)
        let reopened = checks(source, defaults: defaults)
        await reopened.resume(.alpha)
        XCTAssertNil(reopened.lastSuccess)
        source.failure = nil
        source.build = 4
        await reopened.resume(.stable)
        XCTAssertEqual(reopened.phase, .failed)
        XCTAssertEqual(reopened.lastSuccess, first)
        XCTAssertNil(reopened.offer)
    }

    func testRevocationOrReplacementAfterConfirmationCannotOpenTheOldOffer() async throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let source = Source()
        let model = checks(source, defaults: defaults)
        await model.resume(.stable)
        let offer = try XCTUnwrap(model.offer)
        source.failure = ReleaseIssue.unavailable
        let revoked = await model.revalidate(offer, for: .stable)
        XCTAssertFalse(revoked)
        XCTAssertEqual(model.phase, .unavailable)
        source.failure = nil
        source.build = 6
        await model.refresh(.stable)
        let latest = try XCTUnwrap(model.offer)
        let replaced = await model.revalidate(offer, for: .stable)
        XCTAssertFalse(replaced)
        let approved = await model.revalidate(latest, for: .stable)
        XCTAssertTrue(approved)
        await model.resume(.alpha)
        let switched = await model.revalidate(latest, for: .stable)
        XCTAssertFalse(switched)
        XCTAssertEqual(model.channel, .alpha)
    }

    func testExpiredOfferCannotBeConfirmedOrReplaceItsOwnDeadline() async throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let source = Source()
        let model = checks(source, defaults: defaults)
        await model.resume(.stable)
        let old = try XCTUnwrap(model.offer)
        source.clock.addTimeInterval(60)
        await model.refresh(.stable)
        let current = try XCTUnwrap(model.offer)
        source.clock = old.expires
        model.expire(old)
        XCTAssertEqual(model.offer, current)
        source.clock = current.expires
        let approved = await model.revalidate(current, for: .stable)
        XCTAssertFalse(approved)
        XCTAssertNil(model.offer)
        XCTAssertNotNil(model.lastSuccess)
        XCTAssertEqual(source.requests.count, 2)
    }

    func testSignedWithdrawalSurvivesRestartWithoutAdvancingTheLastCheck() async throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let source = Source()
        let model = checks(source, defaults: defaults)
        let first = source.clock
        await model.resume(.stable)
        let old = try XCTUnwrap(model.offer)
        source.clock.addTimeInterval(30)
        source.failure = ReleaseIssue.withdrawn(source.clock)
        let approved = await model.revalidate(old, for: .stable)
        XCTAssertFalse(approved)
        XCTAssertEqual(model.lastSuccess, first)
        let next = checks(source, defaults: defaults)
        source.failure = nil
        for offset in [0.0, 30.0] {
            source.clock = first.addingTimeInterval(offset)
            await next.refresh(.stable)
            XCTAssertNil(next.offer)
            XCTAssertEqual(next.lastSuccess, first)
        }
        await next.resume(.alpha)
        XCTAssertNotNil(next.offer)
        source.clock.addTimeInterval(1)
        await next.refresh(.stable)
        XCTAssertNotNil(next.offer)
    }

    func testReturningToTheSameChannelCannotReuseAnOlderConfirmation() async throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let source = Source()
        let model = checks(source, defaults: defaults)
        await model.resume(.stable)
        let offer = try XCTUnwrap(model.offer)
        source.pauseNext = true
        let confirmation = Task { await model.revalidate(offer, for: .stable) }
        await fulfillment(of: [source.started], timeout: 3)
        await model.resume(.alpha)
        await model.resume(.stable)
        source.waiting?.resume()
        let granted = await confirmation.value
        XCTAssertFalse(granted)
        XCTAssertEqual(model.offer, offer)
    }

    func testSupersededCheckCannotRepopulateThePreviousChannel() async throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let source = Source()
        let model = checks(source, defaults: defaults)
        source.pauseNext = true
        let original = Task { await model.resume(.stable) }
        await fulfillment(of: [source.started], timeout: 3)
        await model.resume(.alpha)
        source.build = 7
        source.waiting?.resume()
        await original.value
        XCTAssertEqual(model.channel, .alpha)
        XCTAssertEqual(model.offer?.release.build, 5)
    }
}
