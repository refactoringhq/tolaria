import Foundation

extension Workspace {
    var referenceLinks: NeighborhoodLinks {
        NeighborhoodLinks(library: library, workspaceAlias: active?.alias)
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
