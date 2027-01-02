import SwiftUI

extension Workspace {
    var navigationTrail: NavigationHistory { history.available(in: library) }

    func cancelNoteSelection() {
        readRequest?.cancel()
        listRequests.cancelNoteSelection()
    }

    func open(_ note: Note, query: String = "", linked: Bool = false) {
        open(note, visit: recentSearches.begin(query, eligible: !note.archived), linked: linked)
    }

    func open(_ note: Note, visit: QuickFindVisit, linked: Bool) {
        if busy {
            readRequest?.cancel()
            listRequests.open(note, visit: visit, in: self, linked: linked)
            return
        }
        perform("mobile.editor.readFailed", reading: NoteReadRequest()) { [self] in
            rememberPosition()
            try await read(note, route: Route(visit: visit, linked: linked))
            withAnimation { rememberVisit(note.path, visit: visit, linked: linked) }
        }
    }

    func showNeighborhood(_ path: String, split: Bool, visit: QuickFindVisit? = nil) {
        guard split else { return show(.neighborhood(path)) }
        let selection = visit ?? recentSearches.begin()
        if busy {
            readRequest?.cancel()
            let vault = active?.id
            listRequests.visit(selectingNote: true) { workspace in
                guard workspace.active?.id == vault else { return }
                workspace.showNeighborhood(path, split: true, visit: selection)
            }
            return
        }
        guard let note = library[path] else { return }
        perform("mobile.editor.readFailed", reading: NoteReadRequest()) { [self] in
            rememberPosition()
            try await read(note, route: Route(visit: selection, neighborhood: true))
            revealCollection(.neighborhood(path), archived: false)
            rememberVisit(path, visit: selection)
        }
    }

    private func rememberPosition() {
        guard let editor else { return }
        history.remember(editor.visitPosition, for: editor.note.path)
    }

    private struct Route {
        var visit = QuickFindVisit()
        var linked = false
        var neighborhood = false
        var backward: Bool?
        var steps = 1
        var comparison: NoteComparisonRequest?

        func retry(vault: Vault, path: String) -> ReadRetry {
            ReadRetry(vault: vault.id, path: path, backward: backward, neighborhood: neighborhood,
                      steps: steps, linked: linked, visit: visit)
        }
    }

    func read(_ note: Note, linked: Bool, comparing request: NoteComparisonRequest? = nil) async throws {
        rememberPosition()
        try await read(note, route: Route(linked: linked, comparison: request))
    }

    private func read(_ note: Note, route: Route, returning position: NotePosition? = nil) async throws {
        guard let disk, let request = readRequest else { throw CancellationError() }
        try request.check()
        if selected?.path == note.path, position == nil {
            presented = nil
            withAnimation { pages = [.list, .editor] }
            return
        }
        let source = try await loadSource(note, route: route, from: disk, request: request)
        try request.check()
        try await discardPristine()
        try request.check()
        let exact = Note(path: note.path, source: source, modified: note.modified, created: note.created)
        if !exact.source.utf8.elementsEqual(note.source.utf8) { replace(exact) }
        let session = EditorSession(note: exact, disk: disk)
        session.restoreVisit(position)
        display(session)
    }

    #if DEBUG && targetEnvironment(simulator)
    private static var failComparison = ProcessInfo.processInfo.environment["TOLARIA_FAIL_FIRST_COMPARISON_READ"] == "1"

    private static func checkComparisonRead(_ route: Route) throws {
        guard route.comparison != nil, failComparison else { return }
        failComparison = false
        throw CocoaError(.fileReadUnknown)
    }
    #endif

    private func loadSource(
        _ note: Note, route: Route, from disk: VaultDisk, request: NoteReadRequest
    ) async throws -> String {
        do {
            #if DEBUG && targetEnvironment(simulator)
            try Self.checkComparisonRead(route)
            #endif
            return try await Self.load(note.path, from: disk, request: request)
        } catch {
            try request.check()
            if let comparison = route.comparison {
                failedComparison = NoteComparisonRetry(target: note, request: comparison)
            } else {
                failedRead = active.map { route.retry(vault: $0, path: note.path) }
            }
            throw error
        }
    }

    private static func load(_ path: String, from disk: VaultDisk, request: NoteReadRequest) async throws -> String {
        #if DEBUG && targetEnvironment(simulator)
        // Give the UI test control of cancellation on one disposable path.
        if ProcessInfo.processInfo.environment["TOLARIA_HOLD_READ_PATH"] == path {
            return try await request.load(timeout: .seconds(45)) {
                try await Task.sleep(for: .seconds(40))
                return try await disk.readSelection(path)
            }
        }
        #endif
        return try await request.load { try await sample(path, from: disk) }
    }

    nonisolated private static func sample(_ path: String, from disk: VaultDisk) async throws -> String {
        #if DEBUG
        let setting = ProcessInfo.processInfo.environment["TOLARIA_READ_DELAY_MS"]
        if let delay = Int(setting ?? ""), (1...30_000).contains(delay) {
            try await Task.sleep(for: .milliseconds(delay))
        }
        #endif
        return try await disk.readSelection(path)
    }

    private func deferTravel(backward: Bool, steps: Int) {
        let session = editor?.id
        let vault = active?.id
        guard let destination = navigationTrail.destination(backward: backward, steps: steps) else { return }
        cancelNoteSelection()
        listRequests.visit(selectingNote: true) { workspace in
            guard workspace.active?.id == vault, workspace.editor?.id == session,
                  let distance = workspace.navigationTrail.distance(to: destination, backward: backward) else { return }
            workspace.travel(backward: backward, steps: distance)
        }
    }

    func travel(backward: Bool, steps: Int = 1) {
        if incoming?.sourceSession != nil { incoming = nil }
        if busy { return deferTravel(backward: backward, steps: steps) }
        perform("mobile.editor.readFailed", reading: NoteReadRequest()) { [self] in
            let leaving = selected?.path
            rememberPosition()
            var proposed = navigationTrail
            guard let target = backward ? proposed.back(steps: steps) : proposed.forward() else { return }
            let route = Route(backward: backward, steps: steps)
            try await restore(target, route: route, position: proposed.position)
            if let leaving, library[leaving] == nil {
                proposed.reconcile(moved: [:], deleted: [leaving])
            }
            finishTravel(to: target, history: proposed)
        }
    }

    private func finishTravel(to target: Location, history proposed: NavigationHistory) {
        let changedCollection = scope != target.scope || showArchived != target.archived
        if editor == nil || changedCollection {
            revealCollection(target.scope, archived: target.archived)
        }
        // The navigation controller already owns the interactive pop.
        // Swap the live editor and its trail together in the same transaction.
        history = proposed
    }

    private func restore(_ target: Location, route: Route, position: NotePosition?) async throws {
        if let path = target.path, let note = library[path] {
            try await read(note, route: route, returning: position)
        } else {
            try await discardPristine()
            editor = nil
            pages = [.list]
        }
    }
}
