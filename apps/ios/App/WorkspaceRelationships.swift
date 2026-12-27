import Foundation

enum RelationshipCollision: Error {
    case occupied(Note)
    case changed
}

extension Workspace {
    var referenceLinks: NeighborhoodLinks {
        NeighborhoodLinks(library: library, workspaceAlias: active?.alias)
    }

    // Offer a newly arrived note only if the rest of the snapshot still matches.
    // Never submit the proposed link or run the creation completion in this case.
    func checkRelationshipDestination(of operation: VaultOperation, in snapshot: VaultSnapshot) throws {
        guard case .revision(let request) = operation, let target = request.creation else { return }
        let stem = target.path.stem.lowercased()
        var files = snapshot.files
        guard let index = files.firstIndex(where: { $0.path.isMarkdownPath && $0.path.stem.lowercased() == stem })
        else { return }
        let file = files.remove(at: index)
        guard let source = file.source, library[file.path] == nil else { throw RelationshipCollision.changed }
        do {
            try verifyContents(VaultSnapshot(files: files, folders: snapshot.folders))
        } catch WorkspaceFileError.externalChange {
            throw RelationshipCollision.changed
        }
        let note = Note(path: file.path, source: source, modified: file.modified, created: file.created)
        throw RelationshipCollision.occupied(note)
    }

    /// The inspector remains open on failure. Build from the settled source and
    /// let the workspace validate its complete snapshot before either file changes.
    func createRelationship(
        from session: EditorSession, make: @escaping @MainActor (RelationshipEditor) throws -> RelationshipCreation
    ) {
        guard !syncing, !busy, editor === session else { return }
        var target: String?
        execute({ [self] in
            guard editor === session, !syncing else { throw WorkspaceFileError.externalChange }
            let relationships = RelationshipEditor(source: session.note, links: referenceLinks)
            let creation = try make(relationships)
            target = creation.target.path
            return .relationship(creation)
        }, completion: { [self] in
            guard let disk, let target, let note = library[target] else { return }
            session.inspector = false
            state.telemetry.capture(.noteCreated)
            revealNewNote(note)
            display(EditorSession(note: note, disk: disk))
            history.visit(Location(scope: scope, path: note.path, archived: showArchived))
        })
    }
}
