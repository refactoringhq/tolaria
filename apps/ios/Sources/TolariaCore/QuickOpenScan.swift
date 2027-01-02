import Foundation

struct QuickOpenReturn {
    let text: String
    let scan: QuickOpenScan
    let cursor: Int?

    func matches(_ query: String, during current: QuickOpenScan) -> Bool {
        text == query && scan == current
    }
}

/// Run on an immutable library snapshot, once per filter change. The input
/// paths already reflect the collection, type, folder and favorite controls.
struct QuickOpenScan: Equatable, Sendable {
    let tokens: [QuickOpenToken]
    let revision: UUID
    let archived: Bool
    let alias: String?
    let within: Set<String>?

    var required: Bool { tokens.contains { $0.quick == nil } }

    private func includes(_ note: Note) -> Bool {
        note.archived == archived && within?.contains(note.path) != false
    }

    func matching(in library: Library) throws -> Set<String> {
        try Task.checkCancellation()
        let test = try QuickOpenCriteria(tokens, library: library, alias: alias)
        var matches = Set<String>()
        for note in library.notes {
            try Task.checkCancellation()
            if includes(note) && test.matches(note) { matches.insert(note.path) }
        }
        try Task.checkCancellation()
        return matches
    }
}

private struct QuickOpenCriteria {
    private var properties = [QuickOpenProperty]()
    private var content = Set<QuickOpenContent>()
    private var connections: QuickOpenConnections?

    init(_ tokens: [QuickOpenToken], library: Library, alias: String?) throws {
        for token in tokens {
            switch token {
            case .quick: break
            case .property(let field): properties.append(field)
            case .content(let flag): content.insert(flag)
            case .relationship(let mode):
                connections = try QuickOpenConnections(mode, library: library, alias: alias)
            }
        }
    }

    func matches(_ note: Note) -> Bool {
        connections?.matches(note) != false && properties.allSatisfy { $0.matches(note) } && includesContent(in: note)
    }

    private func includesContent(in note: Note) -> Bool {
        var needed = content
        if needed.contains(.links), !note.searchRelationships.isEmpty { needed.remove(.links) }
        if needed.isEmpty { return true }
        guard let body = note.previewBody, body.contains("[") else { return false }
        return ReadingRows.parse(BlockLine.lines(body)).contains { row in
            Self.detect(row, needed: &needed)
            return needed.isEmpty
        }
    }

    private static func detect(_ row: ReadingRow, needed: inout Set<QuickOpenContent>) {
        if case .task = row.kind { needed.remove(.tasks) }
        if row.inline.contains(where: { $0.image != nil }) { needed.remove(.images) }
        if row.inline.contains(where: { $0.destination != nil || $0.image?.link != nil }) { needed.remove(.links) }
    }
}

private extension Note {
    var searchRelationships: [InspectorRelationship] {
        invalidFrontmatter ? [] : referenceFields
    }
}

/// Resolve against the whole vault before narrowing the results. A parent
/// can be outside the current folder or a child can be in the archive.
private struct QuickOpenConnections {
    let mode: QuickOpenRelationship
    private var paths = Set<String>()

    init(_ mode: QuickOpenRelationship, library: Library, alias: String?) throws {
        self.mode = mode
        let resolver = NeighborhoodLinks(library: library, workspaceAlias: alias)
        for note in library.notes {
            try Task.checkCancellation()
            for field in note.searchRelationships where accepts(field) {
                include(field, from: note.path, using: resolver)
            }
        }
    }

    private func accepts(_ field: InspectorRelationship) -> Bool {
        mode != .parent || ["belongs_to", "parent"].contains(InspectorSchema.slot(field.key))
    }

    private mutating func include(_ field: InspectorRelationship, from source: String, using links: NeighborhoodLinks) {
        for reference in field.links {
            guard let target = links.resolve(reference.target), target.path != source else { continue }
            paths.insert(source)
            if mode != .parent { paths.insert(target.path) }
        }
    }

    func matches(_ note: Note) -> Bool {
        paths.contains(note.path) != (mode == .unlinked)
    }
}
