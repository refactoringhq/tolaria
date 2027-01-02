import Foundation

/// A saved view can suggest an existing note type. Other fields, including
/// "folder" and "path", are metadata filters, not filesystem destinations.
enum SavedViewDefaults {
    static func creationType(requested: String?, view: SavedView?, library: Library,
                             catalog: @autoclosure () -> TypeCollection, fallback: String) -> String {
        if let requested { return requested }
        guard let view, view.editable, view.warnings.isEmpty, view.draft.valid else { return fallback }
        var target: String?
        guard collect(view.draft.filters, into: &target), let target else { return fallback }
        return existingType(target, in: library, catalog: catalog()) ?? fallback
    }

    private static func collect(_ group: RuleGroup, into target: inout String?) -> Bool {
        guard !group.any else { return false }
        for node in group.children {
            switch node {
            case .group(let child):
                guard collect(child, into: &target) else { return false }
            case .rule(let rule):
                guard accept(rule, into: &target) else { return false }
            }
        }
        return true
    }

    private static func accept(_ rule: ViewRule, into target: inout String?) -> Bool {
        guard ["type", "isa"].contains(rule.field.folded) else { return true }
        guard rule.operation == .equals, !rule.regex else { return false }
        let value = rule.value.folded
        if let target { return target == value }
        target = value
        return true
    }

    private static func existingType(_ target: String, in library: Library, catalog: TypeCollection) -> String? {
        let names = library.types.filter { $0.folded == target }
        guard names.count == 1, let raw = names.first else { return nil }
        let unsafe = CharacterSet(charactersIn: "[]|/#\\").union(.controlCharacters)
        guard raw.rangeOfCharacter(from: unsafe) == nil else { return nil }
        let type = TypeName(raw)
        guard !type.isDefinition, type.instanceName.folded == target else { return nil }
        let definitions = library.notes.filter { $0.type.caseInsensitiveCompare("Type") == .orderedSame }
        let matches = definitions.filter { type.matchesPath($0) || type.matches($0) }
        guard matches.count <= 1 else { return nil }
        // Labels, aliases and filename matches can redirect to a different type.
        guard let section = catalog[raw], section.name.folded == target,
              section.definition?.note.path == matches.first?.path else { return nil }
        return section.name
    }
}
