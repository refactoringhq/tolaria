import Foundation

enum NoteWidth: String, Sendable {
    case normal
    case wide

    init?(_ value: String?) {
        guard let value else { return nil }
        self.init(rawValue: value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased())
    }

    var opposite: Self { self == .normal ? .wide : .normal }

    static func decode(_ source: String?) -> Self? {
        guard let source else { return nil }
        return Self(try? JSONDecoder().decode(String.self, from: Data(source.utf8)))
    }
}

/// Width of the editor's scroll view, including its text container margins.
struct NoteMeasure: Equatable {
    let column: CGFloat
    let inset: CGFloat

    init(width: NoteWidth, available: CGFloat, compact: Bool) {
        switch width {
        case .normal:
            column = min(820, available)
            inset = compact ? 24 : 40
        case .wide:
            column = available
            inset = compact ? 16 : min(72, max(24, available * 0.04))
        }
    }
}

extension Note {
    private func acceptsScalar(_ key: String) -> Bool {
        !invalidFrontmatter && property(key)?.isList != true
    }

    var acceptsNoteIcon: Bool { acceptsScalar("_icon") }
    var acceptsNoteWidth: Bool { acceptsScalar("_width") }

    var noteIcon: String? {
        acceptsNoteIcon ? NoteIconValue.clean(field("_icon")) : nil
    }

    var noteWidth: NoteWidth? {
        acceptsNoteWidth ? NoteWidth(field("_width")) : nil
    }

    // A marked raw edit may already replace the field even while the draft still matches.
    func allowsRawAppearanceEdit(_ draft: String, marked: Bool) -> Bool {
        !marked && source.utf8.elementsEqual(draft.utf8)
    }

    func canSetWidth(_ width: NoteWidth?) -> Bool {
        acceptsNoteWidth && noteWidth != width
    }

    func resolvedWidth(in preferences: VaultListPreferences) -> NoteWidth {
        noteWidth ?? preferences.defaultNoteWidth ?? .normal
    }
}

extension VaultListPreferences {
    func applying(defaultNoteWidth width: NoteWidth) throws -> Self {
        guard width != defaultNoteWidth else { return self }
        guard var config = WhiteboardObject(source ?? "{}") else { throw CocoaError(.fileReadCorruptFile) }
        let key = "defaultNoteWidth"
        if let prior = config[key] {
            _ = try JSONDecoder().decode(String?.self, from: Data(prior.utf8))
        }
        config[key] = try NoteValue.quoted(width.rawValue)
        var updated = try Self(source: config.source)
        updated.origin = origin
        return updated
    }
}
