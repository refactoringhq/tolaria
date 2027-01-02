import Foundation

/// Each exchange keeps both inodes. The private end of a pair tells us
/// which side was committed, even after a crash before any progress write.
struct ReplacementSwap {
    private let pairs: [ReplacementPair]
    private let location: ReplacementLocation

    init?(_ engine: VaultPlanExecutor) throws {
        let plan = engine.plan
        guard let slots = plan.replacement else { return nil }
        guard let root = plan.relocationRoot, plan.transfers.isEmpty, plan.preferences == nil,
              !plan.edits.isEmpty, slots.entries.count == plan.edits.count,
              Set(slots.entries.map(\.id)).count == slots.entries.count else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        let location = ReplacementLocation(root: engine.store.root, record: engine.record,
                                           vault: root, directory: slots.directory)
        self.location = location
        pairs = zip(plan.edits, slots.entries).map { edit, entry in
            ReplacementPair(edit: edit, slot: entry, engine: engine, location: location)
        }
    }

    func requireReady() throws {
        guard try pairs.allSatisfy({ try $0.status() == .ready }) else { throw WorkspaceFileError.externalChange }
    }

    func apply(afterStep: (Int) throws -> Void) throws -> Bool {
        guard (try? pairs.allSatisfy { try $0.status() != .superseded }) == true else { return false }
        for (index, pair) in pairs.enumerated() {
            let exchanged: Bool
            do {
                exchanged = try pair.exchange(reversing: false)
            } catch {
                return false
            }
            if exchanged { try afterStep(index) }
        }
        return (try? pairs.allSatisfy { try $0.status() == .applied }) == true
    }

    /// The history cursor enters rollback before the first reverse exchange.
    /// A replay can only finish withdrawing our own still-identical outputs.
    func withdraw(afterStep: (Int) throws -> Void) throws {
        for (index, pair) in pairs.enumerated().reversed() where try pair.exchange(reversing: true) {
            try afterStep(index)
        }
        // An external writer may have moved our output while the app was
        // stopped. Remember the opposite end before the cursor can advance.
        let stranded = try pairs.filter { try $0.holdsSource() }.map(\.slot)
        guard !stranded.isEmpty else { return }
        try location.directory.requireMatch(location.record)
        let marker = try ReplacementSlots.marker(in: location.record)
        try JSONEncoder().encode(stranded).write(to: marker, options: .atomic)
    }
}

private struct ReplacementLocation {
    let root: URL
    let record: URL
    let vault: WorkspaceDirectoryIdentity
    let directory: WorkspaceDirectoryIdentity
}

private struct ReplacementPair {
    enum Status { case ready, applied, superseded }

    let path: String
    let slot: UUID
    let location: ReplacementLocation
    let source: Version
    let output: Version

    struct Version {
        let identity: LocalVersionIdentity
        let bytes: Data

        func matches(_ url: URL) throws -> Bool {
            guard identity.matchesTransfer(at: url) else { return false }
            return try LocalVersionFile.read(url, limit: bytes.count) == bytes && identity.matchesTransfer(at: url)
        }
    }

    init(edit: VaultRevision, slot: ReplacementSlots.Entry, engine: VaultPlanExecutor, location: ReplacementLocation) {
        self.location = location
        self.slot = slot.id
        path = edit.path
        let first = Version(identity: slot.original, bytes: edit.before)
        let second = Version(identity: slot.revised, bytes: edit.after)
        source = engine.undo ? second : first
        output = engine.undo ? first : second
    }

    func holdsSource() throws -> Bool {
        try source.matches(archive())
    }

    func status() throws -> Status {
        try location.vault.requireMatch(location.root)
        let staged = try archive()
        let installed = try source.matches(staged)
        if !installed, try !output.matches(staged) { return .superseded }
        let expected = installed ? output : source
        guard let live = try destination(), try expected.matches(live),
              let permissions = try mode(of: live), try mode(of: staged) == permissions else { return .superseded }
        return installed ? .applied : .ready
    }

    func exchange(reversing: Bool) throws -> Bool {
        try location.vault.requireMatch(location.root)
        if reversing, try output.matches(archive()) { return false }
        let required: Status = reversing ? .applied : .ready
        guard try status() == required else { return false }
        let staged = try archive()
        guard let live = try destination() else { return false }
        var exchanged = false
        try coordinateWorkspaceRelocation(staged, live) {
            guard try self.status() == required else { return }
            try ReplacementSlots.exchange(live, staged)
            exchanged = true
        }
        return exchanged
    }

    private func archive() throws -> URL {
        try location.directory.requireMatch(location.record)
        return try workspaceFileURL(root: location.record, path: slot.uuidString)
    }

    /// Refuse to exchange a newly restricted note for a more permissive inode.
    /// Check both ends again inside coordination, including for older plans.
    private func mode(of file: URL) throws -> Int? {
        try FileManager.default.attributesOfItem(atPath: file.path)[.posixPermissions] as? Int
    }

    private func destination() throws -> URL? {
        let file = try workspaceFileURL(root: location.root, path: path)
        var names = DirectoryNames()
        do {
            try names.requireSpelling(of: path, in: location.root)
        } catch WorkspaceFileError.externalChange {
            // A missing leaf supersedes our exchange. An unavailable parent
            // must still pause recovery until its contents can be checked.
            let contents = try FileManager.default.contentsOfDirectory(atPath: file.deletingLastPathComponent().path)
            guard !contents.contains(file.lastPathComponent) else { throw WorkspaceFileError.externalChange }
            return nil
        }
        // A confirmed new occupant belongs to the provider. Do not treat
        // a directory at a former note path as an unavailable parent.
        let attributes = try FileManager.default.attributesOfItem(atPath: file.path)
        guard attributes[.type] as? FileAttributeType == .typeRegular else { return nil }
        try ListNoteReadback.requireIndexed(path, in: location.root)
        return file
    }
}
