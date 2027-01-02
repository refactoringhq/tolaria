import Foundation

/// A create-only target and the corresponding source revision are one journal entry.
/// Neither edit is visible to the editor until the workspace has applied the plan.
struct RelationshipCreation: Sendable {
    let source: Note
    let content: String
    let target: Note
}

struct RelationshipEditor {
    let source: Note
    let links: NeighborhoodLinks
    let snapshot: InspectorSnapshot

    init(source: Note, links: NeighborhoodLinks) {
        self.source = source
        self.links = links
        snapshot = InspectorSnapshot(note: source)
    }

    var suggestions: [String] {
        let schema = (try? definition()).map { TypeField.read(from: $0.note) } ?? []
        let declared = schema.filter { $0.kind == .relationship }.map(\.key)
        let names = declared + snapshot.relationships.map(\.key) + ["belongs_to", "related_to", "has"]
        var seen = Set<String>()
        return names.filter { snapshot.canAddRelationship($0) && seen.insert(InspectorSchema.slot($0)).inserted }
    }

    func selected(_ key: String) -> Set<String> {
        let references = snapshot.group(for: key)?.links ?? []
        return Set(references.compactMap { links.resolve($0.target)?.path })
    }

    func adding(_ target: Note, for key: String) throws -> String {
        guard target.path != source.path, links.library[target.path] != nil,
              !selected(key).contains(target.path) else { throw NotePropertyError.unsafeReplacement }
        return try appendedValue(target, for: key, in: links)
    }

    func replacing(_ group: InspectorRelationship, at index: Int, with target: Note) throws -> String {
        guard snapshot.group(for: group.key) == group, group.links.indices.contains(index),
              target.path != source.path, links.library[target.path] != nil,
              !selected(group.key).contains(target.path) else { throw NotePropertyError.unsafeReplacement }
        let old = group.links[index]
        // Keep the author's label. A section fragment belongs to the previous document.
        guard let path = links.relationshipPath(to: target),
              let range = old.raw.range(of: old.target),
              let link = InspectorLink(old.raw.replacingCharacters(in: range, with: path)),
              link.target == path else { throw NotePropertyError.invalidKey }
        return try revising(group, at: index, with: link)
    }

    private func revising(_ group: InspectorRelationship, at index: Int, with link: InspectorLink) throws -> String {
        let items = try group.replacing(index, with: link)
        let list = source.property(group.key)?.isList == true
        let value = list ? try NoteValue.quoted(items) : link.raw
        return try source.setting(group.key, to: value, kind: list ? .list : .text)
    }

    // The title and filename can differ, especially after an external rename.
    // Resolve only the destination the note factory would actually write.
    func occupiedDestination(_ title: String, for key: String, folder: String? = nil) -> Note? {
        guard let destination = try? RelationshipDestination(title, folder: folder, source: source) else { return nil }
        let local = occupant(title: destination.title, folder: destination.folder)
        let root = occupant(title: TypeName(destination.title).normalized, folder: nil)
        // Avoid scanning Type definitions on every keystroke when both paths are free.
        guard local != nil || root != nil, let type = try? targetType(key) else { return nil }
        return TypeName(type).isDefinition ? root : local
    }

    private func occupant(title: String, folder: String?) -> Note? {
        let paths = CreationPaths([])
        guard let path = try? paths.destination(stem: title, folder: folder, unique: false) else { return nil }
        let stem = path.stem.lowercased()
        return links.library.referenceCandidates(path).first { $0.path.stem.lowercased() == stem }
    }

    func replacementCandidate(for link: InspectorLink, key: String) -> Note? {
        guard links.candidates(link.target).isEmpty else { return nil }
        let path = links.localPath(link.path)
        let folder = path != link.path && !path.contains("/") ? "" : nil
        return occupiedDestination(path, for: key, folder: folder)
    }

    func canCreate(_ title: String, for key: String, folder: String? = nil) -> Bool {
        guard (try? RelationshipDestination(title, folder: folder, source: source)) != nil else { return false }
        return links.candidates(title).isEmpty && occupiedDestination(title, for: key, folder: folder) == nil
    }

    func creating(_ title: String, for key: String, folder: String? = nil, now: Date) throws -> RelationshipCreation {
        guard snapshot.canAddRelationship(key), canCreate(title, for: key, folder: folder) else {
            throw NotePropertyError.unsafeReplacement
        }
        let target = try makeTarget(title, key: key, folder: folder, now: now)
        let group = snapshot.group(for: key)
        let projected = links.including(target)
        if group?.links.contains(where: { projected.resolve($0.target)?.path == target.path }) == true {
            return RelationshipCreation(source: source, content: source.source, target: target)
        }
        let value = try appendedValue(target, for: key, in: projected)
        let content = try source.setting(group?.key ?? key, to: value, kind: .list)
        return RelationshipCreation(source: source, content: content, target: target)
    }

    /// The row may have changed before a pending save finished. Never use a stale
    /// offset to rewrite another reference or discard edits to the same property.
    func resolving(_ group: InspectorRelationship, at index: Int, now: Date) throws -> RelationshipCreation {
        guard snapshot.group(for: group.key) == group, group.links.indices.contains(index) else {
            throw NotePropertyError.unsafeReplacement
        }
        let link = group.links[index]
        let target = try missingTarget(link, key: group.key, now: now)
        var content = source.source
        if links.including(target).resolve(link.target)?.path != target.path {
            let replacement = try link.retargeting(to: target, links: links)
            content = try revising(group, at: index, with: replacement)
        }
        return RelationshipCreation(source: source, content: content, target: target)
    }

    func resolvingBodyLink(_ link: InspectorLink, now: Date) throws -> RelationshipCreation {
        guard source.links.contains(link.target) else { throw NotePropertyError.unsafeReplacement }
        let target = try missingTarget(link, key: nil, now: now)
        guard links.including(target).resolve(link.target)?.path == target.path else {
            throw NotePropertyError.unsafeReplacement
        }
        return RelationshipCreation(source: source, content: source.source, target: target)
    }

    private func definition() throws -> TypeDefinition? {
        try TypeDefinition.lookup(TypeName(source.type), in: links.library.notes)
    }

    private func targetType(_ key: String?) throws -> String {
        guard let key, let note = try definition()?.note else { return "Note" }
        let matching = note.fields.keys.filter { InspectorSchema.slot($0) == InspectorSchema.slot(key) }
        guard matching.count < 2 else { throw NoteCreationError.invalidDefault }
        guard let name = matching.first, let item = note.property(name), !item.isList,
              let value = item.text, InspectorLink(value) == nil else { return "Note" }
        let kind = InspectorKind.read(item)
        return kind == .number || kind == .boolean ? "Note" : value
    }

    private func missingTarget(_ link: InspectorLink, key: String?, now: Date) throws -> Note {
        guard links.candidates(link.target).isEmpty else { throw NoteCreationError.duplicatePath }
        let path = links.localPath(link.path)
        let folder = path != link.path && !path.contains("/") ? "" : nil
        return try makeTarget(path, key: key, folder: folder, now: now)
    }

    private func makeTarget(_ title: String, key: String?, folder: String?, now: Date) throws -> Note {
        let destination = try RelationshipDestination(title, folder: folder, source: source)
        return try NoteFactory.make(title: destination.title, type: targetType(key), folder: destination.folder,
                                    notes: links.library.notes, now: now)
    }

    private func appendedValue(_ target: Note, for key: String, in index: NeighborhoodLinks) throws -> String {
        guard snapshot.canAddRelationship(key), let path = index.relationshipPath(to: target) else {
            throw NotePropertyError.invalidKey
        }
        let previous = snapshot.group(for: key)?.values ?? []
        return try NoteValue.quoted(previous + ["[[\(path)]]"])
    }
}

extension NeighborhoodLinks {
    func relationshipPath(to note: Note) -> String? {
        guard let path = reference(to: note.path), !path.contains("#"),
              InspectorLink("[[\(path)]]")?.target == path else { return nil }
        return path
    }
}

private struct RelationshipDestination {
    let title: String
    let folder: String

    init(_ input: String, folder: String?, source: Note) throws {
        let path = input.trimmingCharacters(in: .whitespacesAndNewlines)
        let parts = path.split(separator: "/", omittingEmptySubsequences: false)
        let invalid = CharacterSet.controlCharacters.union(CharacterSet(charactersIn: "#|\\[]:"))
        guard path.rangeOfCharacter(from: invalid) == nil, !parts.contains(""),
              let name = parts.last, name != ".", name != ".." else { throw NoteCreationError.invalidFolder }
        title = String(name).stem.trimmingCharacters(in: .whitespaces)
        guard !title.isEmpty else { throw NoteCreationError.invalidDefault }
        let inherited = source.path.split(separator: "/").dropLast().joined(separator: "/")
        self.folder = folder ?? (parts.count > 1 ? parts.dropLast().joined(separator: "/") : inherited)
    }
}

private extension InspectorLink {
    var path: String { target.prefix { $0 != "#" }.trimmingCharacters(in: .whitespaces) }

    func retargeting(to note: Note, links: NeighborhoodLinks) throws -> InspectorLink {
        let local = links.localPath(path)
        let prefix = path.dropLast(local.count)
        let revised = prefix + (local.isMarkdownPath ? note.path : note.path.wikilinkPath)
        guard let range = raw.range(of: path),
              let link = InspectorLink(raw.replacingCharacters(in: range, with: revised)),
              links.including(note).resolve(link.target)?.path == note.path else {
            throw NotePropertyError.unsafeReplacement
        }
        return link
    }
}
