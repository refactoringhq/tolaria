import Foundation

extension VaultOperations {
    /// The preview identifies a revision but never supplies its bytes. Protect the proposed path before
    /// submitting through createRestoredCopy(_:), which checks the destination again under coordination.
    nonisolated func restoreCopyProposal(for savedNote: Note, version: LocalNoteVersion) async throws -> Note {
        try Task.checkCancellation()
        let store = try managedWorkspaceText(root.absoluteString, home: home)
        let file = try workspaceFileURL(root: store.root, path: savedNote.path)
        guard let identity = LocalVersionIdentity(file) else { throw WorkspaceFileError.externalChange }
        let history = try await localVersions(for: savedNote)
        try Task.checkCancellation()
        guard let verified = history.versions.first(where: { $0.id == version.id }),
              verified.source.utf8.elementsEqual(version.source.utf8),
              !verified.source.utf8.elementsEqual(savedNote.source.utf8),
              LocalVersionIdentity(file) == identity else { throw WorkspaceFileError.externalChange }
        let destination = try recoveredPath(for: savedNote.path, file: file)
        let copy = Note(path: destination, source: verified.source, modified: Date())
        guard !copy.isAttachment, !TypeName(copy.type).isDefinition else { throw WorkspaceFileError.invalidPath }
        try Task.checkCancellation()
        guard LocalVersionIdentity(file) == identity else { throw WorkspaceFileError.externalChange }
        return copy
    }

    /// Keep relative links intact. Count .md and .markdown spellings, case variants and folders as occupied.
    private nonisolated func recoveredPath(for path: String, file: URL) throws -> String {
        let folder = (path as NSString).deletingLastPathComponent
        let names = try FileManager.default.contentsOfDirectory(atPath: file.deletingLastPathComponent().path)
        let paths = names.map { folder.isEmpty ? $0 : folder + "/" + $0 }
        let filename = NoteFilename(path, occupied: paths)
        let stem = String(file.lastPathComponent.stem.unicodeScalars.prefix(42))
        let base = CreationPaths.slug(stem) + "-recovered"
        for index in 1...(names.count + 1) {
            let candidate = index == 1 ? base : base + "-" + String(index)
            if let destination = filename.validate(candidate).destination { return destination }
        }
        throw NoteCreationError.duplicatePath
    }
}

extension VaultOperationPlan {
    /// Exclusive same-volume moves preserve the staged file's identity across creation, Undo and Redo.
    mutating func bindRestoredCopy(_ path: String, in store: WorkspaceTextRecovery, record: URL) throws {
        try validateRestoredCopy()
        guard created == [path], let transfer = transfers.first,
              let identity = LocalVersionIdentity(try transfer.source.url(in: store, record: record)) else {
            throw WorkspaceFileError.externalChange
        }
        restoredCopyIdentity = identity
    }

    /// Only a single standalone creation can retire its intent if the file no longer belongs to us.
    func validateRestoredCopy() throws {
        guard transfers.count == 1, let transfer = transfers.first, case .archive = transfer.source,
              case .file(let path) = transfer.destination, !transfer.before.directory, path.isMarkdownPath,
              created == [path], moved.isEmpty, deleted.isEmpty, edits.isEmpty,
              propertyPath == nil, preferences == nil, localFlag == nil else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
    }
}
