import Foundation

/// User-initiated browser pages. No vault, account, invitation or callback data crosses this boundary.
enum HostedDestination: String, CaseIterable, Sendable {
    case signIn, signUp, recovery, manage, profile, sessions, shared

    var url: URL? {
        URL(string: "https://tolaria.lucaron.in" + page)
    }

    private var page: String {
        switch self {
        case .signIn: "/login"
        case .signUp: "/signup"
        case .recovery: "/reset-passphrase"
        case .manage: "/account"
        case .profile: "/account#you"
        case .sessions: "/account#sessions"
        case .shared: "/shared"
        }
    }
}
