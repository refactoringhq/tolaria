import Foundation

/// A Type save, including all assignment and link rewrites, is one undoable vault operation.
struct TypeMutation: Sendable {
    fileprivate struct Change: Sendable {
        let before: Note?
        let after: Note
        let previousName: String
        var renaming: Bool { previousName != after.title }

        func revisedDefinition(_ note: Note) throws -> Note {
            guard renaming else { return note }
            var updated = note
            for field in TypeField.read(from: note) where referencesPreviousType(field, in: note) {
                let content = try updated.setting(field.key, to: after.title, kind: .text)
                updated = updated.revised(source: content, modified: note.modified)
            }
            return updated
        }

        private func referencesPreviousType(_ field: TypeField, in note: Note) -> Bool {
            guard field.placeholder, field.links.isEmpty,
                  note.property(field.key)?.isList == false else { return false }
            let target = field.value.trimmingCharacters(in: .whitespaces)
            return !target.isEmpty && target.caseInsensitiveCompare(previousName) == .orderedSame
        }

        func revisedContent(_ note: Note, rewritten: String, collection: TypeCollection) throws -> String {
            if note.type.caseInsensitiveCompare("Type") == .orderedSame {
                let schema = note.revised(source: rewritten, modified: note.modified)
                return try revisedDefinition(schema).source
            }
            guard collection.canonical(note.type).folded == previousName.folded else { return rewritten }
            let updated = note.revised(source: rewritten, modified: note.modified)
            return try updated.replacingPrimaryType(with: after.title)
        }
    }

    fileprivate let changes: [Change]

    static func save(_ draft: TypeDraft, in notes: [Note], now: Date) throws -> TypeMutation {
        let before = draft.original?.note
        if let before {
            guard let prior = notes.first(where: { $0.path == before.path }),
                  prior.source.utf8.elementsEqual(before.source.utf8) else { throw WorkspaceFileError.externalChange }
        }
        let after = try draft.edited(in: notes, now: now)
        return TypeMutation(changes: [Change(before: before, after: after, previousName: draft.initialName)])
    }

    static func move(_ name: String, offset: Int, sections: [TypeSection], notes: [Note]) throws -> TypeMutation {
        guard [-1, 1].contains(offset), let index = sections.firstIndex(where: { $0.name == name }),
              sections.indices.contains(index + offset) else { throw WorkspaceFileError.invalidPath }
        var sorted = sections
        sorted.swapAt(index, index + offset)
        let changes: [Change] = try sorted.enumerated().compactMap { order, section in
            if order > max(index, index + offset), section.order == .max { return nil }
            if section.order == order { return nil }
            let now = Date()
            let base = try section.definition ?? TypeDefinition.create(name: section.name, notes: notes, now: now)
            let after = try base.setting(.order, to: String(order), now: now)
            return Change(before: section.definition?.note, after: after.note, previousName: section.name)
        }
        return TypeMutation(changes: changes)
    }
}

extension Note {
    fileprivate func replacingPrimaryType(with name: String) throws -> String {
        guard let property = property("type"), property.isList else {
            return try setting("type", to: name)
        }
        guard var items = property.items, !items.isEmpty else { throw NotePropertyError.unsafeReplacement }
        items[0] = name
        return try setting("type", to: NoteValue.quoted(items), kind: .list)
    }
}

extension VaultOperation {
    static func updatePrimaryType(_ note: Note, to name: String) throws -> Self {
        .revise(path: note.path, before: note.source, after: try note.replacingPrimaryType(with: name))
    }
}

extension VaultOperationPlan {
    mutating func applyType(_ change: TypeMutation, catalog: VaultOperationCatalog, record: URL) throws {
        for entry in change.changes {
            let revision = try entry.revisedDefinition(entry.after)
            if let original = entry.before {
                try updateType(original, revision: revision, catalog: catalog)
            } else {
                try stageCreation(revision, catalog: catalog, record: record)
            }
        }
        if let rename = change.changes.first(where: \.renaming) {
            try rewriteTypeReferences(rename, catalog: catalog)
        }
    }

    mutating func stageCreation(_ note: Note, catalog: VaultOperationCatalog, record: URL) throws {
        _ = try catalog.destination(note.path)
        try stageNewFile(note, record: record)
    }

    mutating func stageNewFile(_ note: Note, record: URL) throws {
        let identifier = UUID()
        let archived = try workspaceFileURL(root: record, path: identifier.uuidString)
        try Data(note.source.utf8).write(to: archived, options: .withoutOverwriting)
        let transfer = try VaultTransfer(from: .archive(identifier), to: .file(note.path), observing: archived)
        transfers.append(transfer)
        created.insert(note.path)
    }

    private mutating func updateType(_ before: Note, revision: Note, catalog: VaultOperationCatalog) throws {
        guard let original = catalog.note(before.path), original.source.utf8.elementsEqual(before.source.utf8) else {
            throw WorkspaceFileError.externalChange
        }
        if original.path == revision.path {
            stage(original, content: revision.source, path: revision.path)
            return
        }
        let file = try catalog.existing(original.path)
        _ = try catalog.destination(revision.path)
        transfers.append(try VaultTransfer(from: .file(original.path), to: .file(revision.path), observing: file))
        moved[original.path] = revision.path
        let edited = Note(path: original.path, source: revision.source, modified: revision.modified)
        let rewritten = VaultLinkRewrite(catalog: catalog, moved: moved).replacingLinks(in: edited)
        stage(original, content: rewritten, path: revision.path)
    }

    private mutating func rewriteTypeReferences(_ rename: TypeMutation.Change, catalog: VaultOperationCatalog) throws {
        let notes = catalog.files.keys.sorted().compactMap(catalog.note)
        let collection = TypeCollection(notes: notes)
        let rewriter = VaultLinkRewrite(catalog: catalog, moved: moved)
        for note in notes where note.path != rename.before?.path {
            let rewritten = moved.isEmpty ? note.source : rewriter.replacingLinks(in: note)
            let content = try rename.revisedContent(note, rewritten: rewritten, collection: collection)
            stage(note, content: content, path: note.path)
        }
    }

    private mutating func stage(_ note: Note, content: String, path: String) {
        guard !note.source.utf8.elementsEqual(content.utf8) else { return }
        edits.append(VaultRevision(note: note, content: content, path: path))
    }
}
