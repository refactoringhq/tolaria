import Foundation

/// Only installed version numbers and known distribution labels may reach the copy preview.
/// A user's preferred update channel is independent of the installed binary.
struct SupportBuild: Equatable, Sendable {
    enum Distribution: String, Sendable { case store, testflight }

    let version: String?
    let number: String?
    let channel: MobileSettings.Channel?
    let distribution: Distribution?
    let systemVersion: String?

    init(info: [String: Any], systemVersion: String) {
        version = Self.numericVersion(info["CFBundleShortVersionString"] as? String)
        number = Self.numericVersion(info["CFBundleVersion"] as? String)
        channel = (info["TolariaReleaseChannel"] as? String).flatMap(MobileSettings.Channel.init(rawValue:))
        distribution = (info["TolariaDistribution"] as? String).flatMap(Distribution.init(rawValue:))
        self.systemVersion = Self.numericVersion(systemVersion)
    }

    private static func numericVersion(_ text: String?) -> String? {
        guard let text, text.range(of: #"^[0-9]{1,10}(\.[0-9]{1,10}){0,2}\z"#,
                                   options: .regularExpression) != nil else { return nil }
        return text
    }
}

enum FeedbackDraft {
    static let limit = 800

    /// Validate without truncating composed characters or changing the user's Markdown.
    static func markdown(_ text: String) -> Data? {
        guard text.count <= limit, text.contains(where: { !$0.isWhitespace }) else { return nil }
        return Data(text.utf8)
    }
}
