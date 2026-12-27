import Foundation
import Observation

@Observable @MainActor
final class ReleaseChecks {
    typealias Channel = MobileSettings.Channel
    typealias Fetch = @MainActor (Channel) async throws -> ReleaseOffer
    enum Phase: String { case idle, checking, current, ready, offline, unavailable, failed }

    private struct Receipt: Codable {
        let checked: Date
        let issued: Date
        let release: ReleaseBuild
    }

    private let defaults: UserDefaults
    private let prefix: String
    private let clock: () -> Date
    private let fetch: Fetch
    private var request = UUID()
    private var attempted: Date?
    private(set) var channel: Channel?
    private(set) var phase = Phase.idle
    private(set) var offer: ReleaseOffer?
    private(set) var lastSuccess: Date?

    init(defaults: UserDefaults, distribution: String, clock: @escaping () -> Date = Date.init,
         fetch: @escaping Fetch) {
        self.defaults = defaults
        prefix = "tolaria.ios.release.v1.\(distribution)."
        self.clock = clock
        self.fetch = fetch
    }

    func resume(_ selection: Channel) async {
        if channel == selection, let attempted, phase != .idle {
            let age = clock().timeIntervalSince(attempted)
            if (0..<60).contains(age), offer.map({ $0.expires > clock() }) ?? true { return }
        }
        await refresh(selection)
    }

    @discardableResult
    func refresh(_ selection: Channel) async -> Bool {
        let identity = UUID()
        request = identity
        channel = selection
        attempted = clock()
        phase = .checking
        offer = nil
        lastSuccess = nil
        let key = prefix + selection.rawValue
        do {
            let previous = try receipt(key)
            lastSuccess = previous?.checked
            let result = try await fetch(selection)
            guard request == identity else { return false }
            try Task.checkCancellation()
            try accept(result, previous: previous, key: key)
            return true
        } catch ReleaseIssue.withdrawn(let issued) {
            rememberWithdrawal(issued, key: key)
            if identity == request { phase = .unavailable }
        } catch {
            if request == identity { phase = Self.failure(error) }
        }
        return false
    }

    func expire(_ expected: ReleaseOffer) {
        guard expected == offer, clock() >= expected.expires else { return }
        offer = nil
        phase = .idle
    }

    private func rememberWithdrawal(_ issued: Date, key: String) {
        guard issued > withdrawal(key) else { return }
        defaults.set(issued, forKey: key + ".withdrawn")
        if let channel, prefix + channel.rawValue == key, let offer, offer.issued <= issued {
            self.offer = nil
            phase = .unavailable
        }
    }

    private func withdrawal(_ key: String) -> Date {
        defaults.object(forKey: key + ".withdrawn") as? Date ?? .distantPast
    }

    /// Check the exact release before suspending editing for the final save.
    func revalidate(_ expected: ReleaseOffer, for selection: Channel) async -> Bool {
        expire(expected)
        guard selection == channel, offer == expected, await refresh(selection) else { return false }
        return channel == selection && phase == .ready && offer?.release == expected.release
            && offer?.embeddedChannel == expected.embeddedChannel && offer?.destination == expected.destination
    }

    private func receipt(_ key: String) throws -> Receipt? {
        guard let value = defaults.object(forKey: key) else { return nil }
        guard let data = value as? Data else { throw ReleaseIssue.invalid }
        let decoded = try JSONDecoder().decode(Receipt.self, from: data)
        guard decoded.release.valid else { throw ReleaseIssue.invalid }
        return decoded
    }

    private func accept(_ result: ReleaseOffer, previous: Receipt?, key: String) throws {
        guard result.issued > withdrawal(key) else { throw ReleaseIssue.unavailable }
        if let previous {
            guard result.issued >= previous.issued,
                  try result.release.compare(to: previous.release) != .orderedAscending else {
                throw ReleaseIssue.invalid
            }
        }
        let checked = clock()
        guard result.issued <= checked, checked < result.expires else { throw ReleaseIssue.invalid }
        let receipt = Receipt(checked: checked, issued: result.issued, release: result.release)
        defaults.set(try JSONEncoder().encode(receipt), forKey: key)
        lastSuccess = checked
        offer = result.eligible ? result : nil
        phase = result.eligible ? .ready : .current
    }

    private static func failure(_ error: Error) -> Phase {
        if Task.isCancelled || error is CancellationError { return .idle }
        if case ReleaseIssue.unavailable = error { return .unavailable }
        if let network = error as? URLError, network.code == .notConnectedToInternet { return .offline }
        return .failed
    }
}
