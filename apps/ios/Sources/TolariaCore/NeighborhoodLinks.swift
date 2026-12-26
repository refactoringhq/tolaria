import Foundation

/// Use the same exact-path and unique-name policy as the editor. Partial paths
/// may only disambiguate a single note, never override an exact target.
final class NeighborhoodLinks {
    let library: Library
    private let alias: String?
    private lazy var suffixes: [String: Set<String>] = indexSuffixes()

    init(library: Library, workspaceAlias: String?) {
        self.library = library
        alias = workspaceAlias?.folded
    }

    func resolve(_ link: String) -> Note? {
        if let note = library.resolve(link) { return note }
        let matches = candidates(link)
        return matches.count == 1 ? matches.first : nil
    }

    func candidates(_ link: String) -> [Note] {
        let direct = library.referenceCandidates(link)
        guard direct.isEmpty else { return direct }
        let target = InspectorLink(link)?.target ?? link
        let path = target.prefix { $0 != "|" && $0 != "#" }.trimmingCharacters(in: .whitespaces)
        guard path.contains("/") else { return [] }
        let unscoped = localPath(path)
        let local = library.referenceCandidates(unscoped)
        guard local.isEmpty else { return local }
        return suffixes[unscoped.folded.stem]?.sorted().compactMap { library[$0] } ?? []
    }

    func localPath(_ path: String) -> String {
        guard let slash = path.firstIndex(of: "/"), String(path[..<slash]).folded == alias else { return path }
        return String(path[path.index(after: slash)...])
    }

    func including(_ note: Note) -> NeighborhoodLinks {
        NeighborhoodLinks(library: library.replacing(note), workspaceAlias: alias)
    }

    /// Keep a workspace prefix or omit the extension only if opening that
    /// spelling returns the intended file in this exact inventory.
    func reference(to path: String, prefix: String = "") -> String? {
        let stem = path.stem
        if !prefix.isEmpty, resolve(prefix + stem)?.path == path { return prefix + stem }
        if resolve(stem)?.path == path { return stem }
        return resolve(path)?.path == path ? path : nil
    }

    private func indexSuffixes() -> [String: Set<String>] {
        var result = [String: Set<String>]()
        for note in library.notes {
            var suffix = note.path.folded.stem.split(separator: "/").dropFirst()
            while suffix.count >= 2 {
                result[suffix.joined(separator: "/"), default: []].insert(note.path)
                suffix = suffix.dropFirst()
            }
        }
        return result
    }
}

extension Note {
    /// Read the already-parsed frontmatter. Re-parsing YAML per note would
    /// turn every inspector opening into another vault scan.
    var referenceFields: [InspectorRelationship] {
        fields.compactMap { name, text in
            guard text.contains("[["), Self.relationshipKey(name),
                  let values = property(name)?.items else { return nil }
            return InspectorRelationship(key: name, values: values)
        }
    }

    private static func relationshipKey(_ name: String) -> Bool {
        let ignored = ["type", "isa", "tags", "aliases", "title", "status", "color", "template", "view", "visible"]
        let key = NoteHeader.canonical(name)
        return !key.hasPrefix("_") && !ignored.contains(key)
    }
}
