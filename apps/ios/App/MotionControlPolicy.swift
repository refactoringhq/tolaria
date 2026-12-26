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
#endif
