import Foundation

extension ReleaseCatalog {
    enum Installation: String { case unchanged, installed, different }

    private struct Handoff: Codable {
        let original: Identity
        let expected: Identity
        let selected: MobileSettings.Channel
    }

    private struct Identity: Codable, Equatable {
        let release: ReleaseBuild
        let channel: MobileSettings.Channel
        let distribution: String
    }

    private var identity: Identity {
        Identity(release: installed, channel: running, distribution: distribution)
    }

    private static let handoffKey = "tolaria.ios.release.v1.handoff"

    func recordHandoff(_ offer: ReleaseOffer, for channel: MobileSettings.Channel, defaults: UserDefaults) {
        let target = Identity(release: offer.release, channel: offer.embeddedChannel, distribution: distribution)
        let receipt = Handoff(original: identity, expected: target, selected: channel)
        if let data = try? JSONEncoder().encode(receipt) {
            defaults.set(data, forKey: Self.handoffKey)
        }
    }

    /// Opening a listing can leave the old binary installed indefinitely.
    /// Only a new launch with the expected signed identity confirms the upgrade.
    func reconcile(defaults: UserDefaults) -> Installation? {
        guard let data = defaults.data(forKey: Self.handoffKey),
              let receipt = try? JSONDecoder().decode(Handoff.self, from: data) else { return nil }
        if receipt.original == identity { return .unchanged }
        defaults.removeObject(forKey: Self.handoffKey)
        return receipt.expected == identity ? .installed : .different
    }
}
