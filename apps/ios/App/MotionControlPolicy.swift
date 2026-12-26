#if DEBUG
import Foundation

/// Only fixed application controls qualify. Dynamic identifiers never become probe metadata.
enum MotionControlKey: String {
    case compose = "library.compose"
    case menu = "library.more"
    case startup = "startup.browse"
    case properties = "note.properties"
    case toolbar = "note.more"

    init?(_ identifier: String?) {
        guard let identifier else { return nil }
        self.init(rawValue: identifier)
    }

    var role: MotionRole {
        switch self {
        case .compose: .compose
        case .menu, .startup: .menu
        case .properties: .header
        case .toolbar: .toolbar
        }
    }
}

struct MotionDiscovery {
    private var next = -Double.infinity
    private var attempts = 0

    mutating func invalidate(_ role: MotionRole) {
        guard role != .row && role != .selectedRow else { return }
        next = -Double.infinity
        attempts = 0
    }

    mutating func due(at timestampMs: Double) -> Bool {
        guard timestampMs >= next else { return false }
        attempts += 1
        next = timestampMs + (attempts <= 3 ? 100 : 750)
        return true
    }
}
#endif
