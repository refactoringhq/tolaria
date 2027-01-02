import Foundation

/// Capture the collection chosen in the palette. A view's display name is
/// not its identity, as multiple view files can have the same title.
indirect enum PaletteColumns: Identifiable {
    case inbox
    case all
    case type(TypeSection)
    case view(SavedView)

    init?(scope: CollectionScope, type: TypeSection? = nil, view: SavedView? = nil) {
        switch scope {
        case .inbox: self = .inbox
        case .all: self = .all
        case .type:
            guard let type else { return nil }
            self = .type(type)
        case .view(let key):
            guard let view, view.editable, key == view.path || key == view.name else { return nil }
            self = .view(view)
        case .favorites, .archive, .folder, .neighborhood: return nil
        }
    }

    var id: CollectionScope {
        switch self {
        case .inbox: .inbox
        case .all: .all
        case .type(let section): .type(section.name)
        case .view(let view): .view(view.path)
        }
    }

    func keywords(_ text: (String) -> String) -> [String] {
        // Preserve the mobile search aliases as well as the localized generic
        // query. Some languages insert the list name inside that query.
        var terms = ["columns", "chips", "properties", "note list",
                     text("noteList.properties.customizeColumns"), text("inspector.title.properties"),
                     text("noteList.properties.showInNoteList")]
        if case .type(let section) = self { terms += [section.name, section.label] }
        return terms
    }

    func title(_ text: (String) -> String) -> String {
        switch self {
        case .inbox: text("noteList.properties.customizeInboxColumns")
        case .all: text("noteList.properties.customizeAllColumns")
        case .type: text("noteList.properties.customizeColumns")
        case .view(let view):
            text("noteList.properties.customizeViewColumns").replacingOccurrences(of: "{name}", with: view.name)
        }
    }
}
