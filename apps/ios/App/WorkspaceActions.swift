import Foundation
import SwiftUI

enum PhonePage: Hashable {
    case list, editor, trash
    case trashed(TrashItem)
}

enum Presentation: String, Identifiable {
    case settings, vaults, search, commands, sync, create, newType, newView
    case welcomeSetup, welcomeAccount
    var id: String { rawValue }
}

// Presentation only. Commands, navigation and persistence still use the live editor and library.
struct DraftReplacement {
    let editor: EditorSession
    let scope: CollectionScope
    let archived: Bool
    let library: Library
}

extension Workspace {
    var displayedEditor: EditorSession? { editor ?? replacingDraft?.editor }

    var displayedLibrary: Library { replacingDraft?.library ?? library }
    var rows: [Note] { rows(in: library) }

    func rows(in library: Library) -> [Note] {
        if scope == .favorites { return pendingRows.favorites(in: library) }
        if case .view = scope { return currentView?.rows(in: library) ?? [] }
        if case .type(let name) = scope {
            return typeCatalog(in: library).rows(name, in: library.notes, archived: showArchived)
        }
        return library.members(of: scope, archived: showArchived)
    }

    func replace(_ note: Note) {
        let definitionChanged = note.type == "Type" || library[note.path]?.type == "Type"
        library = library.replacing(note)
        if definitionChanged { updateDefinitions() }
        updateStartupList()
    }

    func create(type requested: String? = nil, title: String = "", in folder: String? = nil) {
        guard !creatingNote, !preparingUpdate else { return }
        if busy {
            // A live rename can accept more typing. Recheck the draft after it ends.
            queueCreation { $0.create(type: requested, title: title, in: folder) }
            return
        }
        // An autosave can be in flight without a workspace operation. Join it
        // before committing to a new file so navigation can still supersede it.
        if editor?.needsSaveBeforeCreation == true {
            perform {}
            guard busy else { return }
            queueCreation { $0.startCreation(type: requested, title: title, in: folder) }
        } else {
            startCreation(type: requested, title: title, in: folder)
        }
    }

    func startCreation(type requested: String?, title: String, in folder: String?,
                       comparing request: NoteComparisonRequest? = nil) {
        guard let disk, let operations else { return }
        if let folder, !folders.contains(folder) { return }
        let fallback = defaultType
        if TypeName(requested ?? fallback).isDefinition && title.isEmpty {
            presented = .newType
            return
        }
        perform(activity: .creatingNote) { [self] in
            defer { replacingDraft = nil }
            let reference = try await request?.verified(in: self)
            try await prepareDraftReplacement()
            try await recoverOperations()
            let destination = folder.map(CollectionScope.folder) ?? scope
            let type = SavedViewDefaults.creationType(requested: requested, view: currentView, library: library,
                                                      catalog: typeCatalog, fallback: fallback)
            let note = try NoteFactory.make(title: title, type: type, folder: folder ?? currentFolder,
                                            notes: library.notes, now: Date(),
                                            organized: writingWorkflow?.filesNewNote(in: destination) == true)
            let created = newFiles(for: note)
            let change = try await operations.create(created)
            guard change.changedPaths.contains(note.path) else { throw WorkspaceFileError.externalChange }
            reflectCreation(created, change: change, folder: folder)
            revealNewNote(note)
            display(EditorSession(note: note, disk: disk, created: title.isEmpty))
            history.visit(Location(scope: scope, path: note.path), linked: reference != nil)
            if let reference { showComparison(reference) }
        }
    }

    private func prepareDraftReplacement() async throws {
        if tabletList != nil, let editor, editor.pristine {
            replacingDraft = DraftReplacement(editor: editor, scope: scope, archived: showArchived, library: library)
        }
        try await discardPristine()
        #if DEBUG && targetEnvironment(simulator)
        if replacingDraft != nil, ProcessInfo.processInfo.environment["TOLARIA_DELAY_DRAFT_REPLACEMENT"] == "1" {
            try await Task.sleep(for: .seconds(4))
        }
        #endif
    }

    // A newer selection replaces this request. Let writes finish before leaving the draft.
    private func queueCreation(_ create: @escaping @MainActor (Workspace) -> Void) {
        let vault = active?.id
        let archived = showArchived
        // A neighborhood follows its renamed note without changing the user's selection.
        var destinations = [scope]
        if let move = automaticNames.moving, scope == .neighborhood(move.note.path) {
            destinations.append(.neighborhood(move.destination))
        }
        readRequest?.cancel()
        listRequests.queueCreation { [destinations] workspace in
            guard workspace.failed == nil, workspace.failedWrite == nil,
                  workspace.active?.id == vault, workspace.showArchived == archived,
                  destinations.contains(workspace.scope) else { return }
            create(workspace)
        }
        #if DEBUG && targetEnvironment(simulator)
        // Simulate cancellation of the captured workspace task at background expiry.
        if ProcessInfo.processInfo.environment["TOLARIA_CANCEL_SAVE_TASK"] == "1" {
            operation?.cancel()
        }
        #endif
    }

    private func reflectCreation(_ created: [Note], change: VaultChange, folder: String?) {
        lastOperation = change
        state.telemetry.capture(.noteCreated)
        for item in created { replace(item) }
        markChanged(Array(change.changedPaths))
        if let folder {
            scope = .folder(folder)
            showArchived = false
        }
    }

    private func newFiles(for note: Note) -> [Note] {
        guard note.type == "Note", let definition = NoteFactory.defaultNoteTypeIfMissing(
            notes: library.notes + [note], now: Date()
        ) else { return [note] }
        return [note, definition]
    }

    var defaultType: String {
        if case .type(let name) = scope { return name }
        return "Note"
    }

    var currentFolder: String? {
        if case .folder(let name) = scope { return name }
        return nil
    }

    func flag(_ note: Note, _ key: String, enabled: Bool) {
        guard let vault = active?.id else { return }
        var original = note
        if let editor, editor.note.path == note.path {
            guard editor.represents(note) else {
                failed = "mobile.sync.stale"
                return
            }
            guard editor.finishComposition() else { return }
            original = editor.currentNote()
        }
        let edit = FlagEdit(vault: vault, note: original, key: key, enabled: enabled)
        let preview = FlagEdit(vault: vault, note: note, key: key, enabled: enabled)
        schedule(ListWrite(edit: .flag(edit), preview: .flag(preview), filing: inboxFiling(for: edit)))
    }

    func selectVault(_ vault: Vault) {
        perform("mobile.vaults.catalogFailed") { [self] in
            try await activate(vault)
        }
    }

    func createVault(name: String) {
        guard let store else { return }
        perform("mobile.vaults.folderCatalogFailed") { [self] in
            try await load(store.create(name: name))
            state.telemetry.capture(.vaultCreated(.local))
        }
    }

    func receiveFolder(_ result: FileSelection) {
        switch result {
        case .cancelled: break
        case .failed: folderFailed(FolderOpenFailure(stage: .picker))
        case .selected(let url): linkFolder(url)
        }
    }

    private func folderFailed(_ failure: FolderOpenFailure) {
        failed = failure.message
        state.telemetry.capture(.folderFailed(failure.stage))
    }

    private func linkFolder(_ url: URL) {
        guard let store, !busy, !syncing, editor?.finishComposition() != false else {
            folderFailed(FolderOpenFailure(stage: .prepare))
            return
        }
        perform("mobile.vaults.folderReadFailed") { [self] in
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            do {
                switch try await store.openFolder(url: url) {
                case .existing(let vault):
                    try await activate(vault)
                case .created(let opened):
                    try await load(opened)
                    state.telemetry.capture(.vaultCreated(.folder))
                }
            } catch let failure as FolderOpenFailure {
                folderFailed(failure)
            } catch {
                if !FileSelection.isCancellation(error) { folderFailed(FolderOpenFailure(stage: .prepare)) }
            }
        }
    }

    func copyLink(_ note: Note) {
        copyLink(path: note.path)
    }

    func copyLink(path: String) {
        guard let vault = active else { return }
        let links = VaultLinks(catalog.vaults)
        let slug = links.slug(for: vault)
        guard (try? links.resolve(slug)) == vault else {
            failed = VaultLinkError.ambiguousVault.rawValue
            return
        }
        guard let url = NoteLink(vault: slug, path: path)?.url else {
            failed = "deepLinks.error.unsafePath"
            return
        }
        UIPasteboard.general.url = url
    }

    func requireCurrentLink(_ link: NoteLink?) throws {
        try Task.checkCancellation()
        guard link != nil else { return }
        try readRequest?.check()
        if incoming != nil { throw CancellationError() }
    }

    func followDestination(_ link: NoteLink) async {
        do {
            try await openDestination(link)
            failed = nil
            state.telemetry.capture(.deepLink(.opened))
        } catch is CancellationError {
            return
        } catch {
            guard (try? requireCurrentLink(link)) != nil else { return }
            if failedRead != nil {
                failed = "mobile.editor.readFailed"
                return
            }
            let issue = error as? VaultLinkError ?? .unavailableVault
            failed = issue.rawValue
            state.telemetry.capture(.deepLink(issue.outcome))
        }
    }

    private func openDestination(_ link: NoteLink) async throws {
        let vault = try VaultLinks(catalog.vaults).resolve(link.vault)
        let switching = active != vault
        if switching {
            try await activate(vault, link: link)
        } else {
            try await ReaderWork.run { try link.requireFile(in: vault) }
        }
        try requireCurrentLink(link)
        switch link.destination(in: library, assets: assets) {
        case .note(let note):
            try await openLinkedNote(note, from: link, switching: switching)
        case .asset(let asset):
            linkedAsset = asset
        case nil:
            throw VaultLinkError.missingFile
        }
    }

    private func openLinkedNote(_ note: Note, from link: NoteLink, switching: Bool) async throws {
        let linked = !switching && link.sourceSession != nil && link.sourceSession == editor?.id
        if switching, let disk {
            display(EditorSession(note: note, disk: disk))
        } else {
            do {
                try await read(note, linked: linked)
            } catch {
                if link.fragment != nil { failedRead?.headingLink = link }
                throw error
            }
        }
        if let fragment = link.fragment { editor?.tools.requestHeading(fragment) }
        history.visit(Location(scope: scope, path: note.path, archived: showArchived), linked: linked)
    }
}
