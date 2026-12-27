import Foundation

struct Neighborhood {
    let source: Note
    let groups: [NeighborhoodGroup]
    fileprivate let library: Library

    var references: [NeighborhoodGroup] { groups.filter { $0.kind != .direct } }
    var notes: [Note] { [source] + groups.flatMap(\.notes) }

    func filtered(
        by query: String, preferences: VaultListPreferences = VaultListPreferences(), display: (Note) -> [String]
    ) -> Neighborhood {
        let filter = CollectionFilter(query, preferences: preferences)
        guard !filter.isEmpty else { return self }
        let visible = groups.compactMap { group -> NeighborhoodGroup? in
            let notes = filter.filter(group.notes, in: library, display: display)
            guard !notes.isEmpty else { return nil }
            return NeighborhoodGroup(kind: group.kind, label: group.label, notes: notes, key: group.key)
        }
        return Neighborhood(source: source, groups: visible, library: library)
    }
}

struct NeighborhoodGroup: Identifiable {
    enum Kind: String { case instances, direct, inverse, backlinks }

    enum Label: Hashable {
        case instances, children, events, referencedBy, backlinks, belongsTo, relatedTo, has
        case custom(String)

        fileprivate var inverseOrder: String {
            switch self {
            case .children: "0"
            case .events: "1"
            case .referencedBy: "2"
            case .has: "3has"
            case .custom(let text): "3" + text.folded
            default: "4"
            }
        }
    }

    let kind: Kind
    let label: Label
    let notes: [Note]
    fileprivate let key: String

    var id: String { kind.rawValue + "." + key }
}

extension Library {
    func neighborhood(
        for source: Note, workspaceAlias: String? = nil, scope: NeighborhoodRequest.Scope = .full
    ) -> Neighborhood {
        let resolver = NeighborhoodLinks(library: self, workspaceAlias: workspaceAlias)
        // Properties renders editable outgoing links directly from the note header.
        let direct = scope == .full ? resolver.outgoing(source) : []
        let incoming = resolver.incoming(source, scope: scope)
        let groups = incoming.instances + direct + incoming.inverse + incoming.backlinks
        return Neighborhood(source: source, groups: groups, library: self)
    }
}

/// A group owns its own identity set. A note may simultaneously be a child and a backlink.
private struct IncomingNotes {
    typealias Group = NeighborhoodGroup
    var typed: [Note] = []
    var linked: [Note] = []
    var byLabel = [Group.Label: [Note]]()

    var instances: [Group] {
        typed.isEmpty ? [] : [Group(kind: .instances, label: .instances, notes: typed, key: "type")]
    }

    var backlinks: [Group] {
        linked.isEmpty ? [] : [Group(kind: .backlinks, label: .backlinks, notes: linked, key: "body")]
    }

    var inverse: [Group] {
        byLabel.keys.sorted { $0.inverseOrder < $1.inverseOrder }.map { label in
            Group(kind: .inverse, label: label, notes: byLabel[label] ?? [], key: String(describing: label))
        }
    }
}

private extension NeighborhoodLinks {
    func outgoing(_ source: Note) -> [NeighborhoodGroup] {
        source.referenceFields.sorted { $0.key.folded < $1.key.folded }.compactMap { field in
            var seen: Set<String> = [source.path]
            let notes = field.links.compactMap { resolve($0.target) }
                .filter { seen.insert($0.path).inserted }
                .sorted { $0.modified > $1.modified }
            guard !notes.isEmpty else { return nil }
            return NeighborhoodGroup(kind: .direct, label: field.groupLabel, notes: notes, key: field.key)
        }
    }

    func incoming(_ source: Note, scope: NeighborhoodRequest.Scope) -> IncomingNotes {
        var groups = IncomingNotes()
        var seen: Set<String> = [source.path]
        let typeName = source.type == "Type" ? source.title : nil
        for note in library.notes where seen.insert(note.path).inserted {
            if let typeName, note.type == typeName { groups.typed.append(note) }
            if scope == .full, note.links.contains(where: { bodyTarget($0, from: note.path)?.path == source.path }) {
                groups.linked.append(note)
            }
            for label in inverseLabels(from: note, to: source) { groups.byLabel[label, default: []].append(note) }
        }
        return groups
    }

    private func inverseLabels(from note: Note, to source: Note) -> Set<NeighborhoodGroup.Label> {
        Set(note.referenceFields.compactMap { relation in
            guard relation.links.contains(where: { resolve($0.target)?.path == source.path }) else { return nil }
            return relation.inverseLabel(for: note)
        })
    }
}

private extension InspectorRelationship {
    var groupLabel: NeighborhoodGroup.Label {
        let words = key.split { $0 == "_" || $0 == "-" || $0.isWhitespace }
        let normalized = words.joined(separator: " ").lowercased()
        switch normalized {
        case "belongs to", "belongsto": return .belongsTo
        case "related to", "relatedto": return .relatedTo
        case "has": return .has
        default: return .custom(words.map { $0.prefix(1).uppercased() + $0.dropFirst() }.joined(separator: " "))
        }
    }

    func inverseLabel(for note: Note) -> NeighborhoodGroup.Label {
        switch groupLabel {
        case .belongsTo: note.type == "Event" ? .events : .children
        case .relatedTo: note.type == "Event" ? .events : .referencedBy
        default: groupLabel
        }
    }
}
