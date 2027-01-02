import SwiftUI

struct LocalVersionList: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var failed = false
    @State private var attempt = 0
    @State private var snapshot: LocalVersionSnapshot?
    private var revision: Note? { snapshot?.current }
    private var earlier: [LocalNoteVersion] { snapshot?.history.versions ?? [] }
    let editor: EditorSession

    var body: some View {
        NavigationStack {
            Group {
                if let revision {
                    history(for: revision)
                } else if failed {
                    ContentUnavailableView {
                        Label(tr("mobile.versions.title"), phosphor: "clock-counter-clockwise")
                    } description: {
                        Text(tr("mobile.versions.failed"))
                    } actions: {
                        Button(tr("pulse.retry")) { attempt += 1 }
                    }
                } else {
                    ProgressView()
                }
            }
            .navigationTitle(tr("mobile.versions.title"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { close }
        }
        .task(id: attempt) { await load() }
        .onChange(of: model.active?.id) { dismiss() }
        .onChange(of: model.editor?.id) { dismiss() }
        .onChange(of: editor.source) { if revision != nil { dismiss() } }
        .onChange(of: editor.note.path) { dismiss() }
    }

    private var close: some ToolbarContent {
        ToolbarItem(placement: .confirmationAction) {
            Button(tr("common.done")) { dismiss() }
                .accessibilityIdentifier("versions.close")
        }
    }

    private func history(for note: Note) -> some View {
        List {
            Section {
                row(0, note: note, version: nil)
                ForEach(earlier.indices, id: \.self) { index in
                    row(index + 1, note: note, version: earlier[index])
                }
            } header: {
                Text(verbatim: note.title)
            } footer: {
                Text(tr(footer))
            }
        }
        .listStyle(.insetGrouped)
    }

    private var footer: String {
        if snapshot?.history.partial == true { return "mobile.versions.partial" }
        return earlier.isEmpty ? "mobile.versions.empty" : "mobile.versions.help"
    }

    private func row(_ number: Int, note: Note, version: LocalNoteVersion?) -> some View {
        let source = version?.source ?? note.source
        let title = number == 0 ? tr("mobile.versions.current") :
            tr("mobile.versions.previous").replacingOccurrences(of: "{number}", with: number.formatted())
        let preview = MarkdownDocument(String(source.prefix(4096)))
        return NavigationLink {
            LocalVersionPreview(title: title, path: note.path, source: source,
                                current: version == nil ? nil : note.source, close: { dismiss() },
                                allowsRestore: LocalVersionSnapshot.allows(note),
                                restoreHere: { if let version { restoreInPlace(version) } },
                                restore: { if let version { restore(version, for: note) } })
        } label: {
            HStack(spacing: 12) {
                PhosphorMark("clock-counter-clockwise", size: 23)
                    .foregroundStyle(number == 0 ? Color.green : Color.secondary)
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).font(.body.weight(.medium))
                    if !preview.unclosed && !preview.body.isEmpty {
                        Text(verbatim: String(preview.body.prefix(140)))
                            .lineLimit(2)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .padding(.vertical, 4)
        }
        .accessibilityIdentifier("versions.row.\(number)")
    }

    private func load() async {
        failed = false
        do {
            guard let store = model.operations, canRead, editor.finishComposition() else {
                throw WorkspaceFileError.externalChange
            }
            if editor.needsSaveBeforeCreation { try await editor.flush() }
            try Task.checkCancellation()
            let note = editor.note
            guard matches(note, store: store) else { throw WorkspaceFileError.externalChange }
            let sample = try await store.localVersionSnapshot(for: note)
            try Task.checkCancellation()
            guard matches(note, store: store) else { throw WorkspaceFileError.externalChange }
            snapshot = sample
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }

    private func restoreInPlace(_ version: LocalNoteVersion) {
        guard let snapshot, let store = model.operations, matches(snapshot.current, store: store) else {
            dismiss()
            model.failed = "mobile.native.historyConflict"
            return
        }
        let request = VersionRestoreRequest(snapshot: snapshot, version: version, store: store, editor: editor)
        dismiss()
        model.perform("mobile.native.historyConflict") { try await request.apply(in: model) }
    }

    private func restore(_ version: LocalNoteVersion, for note: Note) {
        guard let store = model.operations, matches(note, store: store) else {
            dismiss()
            model.failed = "mobile.native.historyConflict"
            return
        }
        dismiss()
        model.perform("mobile.native.historyConflict") {
            try await model.recoverOperations()
            let copy = try await store.restoreCopyProposal(for: note, version: version)
            try Task.checkCancellation()
            guard model.operations === store, model.editor === editor, editor.suspended,
                  editor.note.path.utf8.elementsEqual(note.path.utf8),
                  editor.source.utf8.elementsEqual(note.source.utf8) else { throw WorkspaceFileError.externalChange }
            _ = try await store.retainPrivateFiles([copy.path])
            let change = try await store.createRestoredCopy(copy)
            try await model.reflect(change)
            guard change.changedPaths.contains(copy.path), let saved = model.library[copy.path],
                  saved.source.utf8.elementsEqual(copy.source.utf8) else { throw WorkspaceFileError.externalChange }
            model.state.telemetry.capture(.editor(.restoreCopy))
            if !model.listRequests.hasPendingNavigation { model.open(saved, linked: true) }
        }
    }

    private var canRead: Bool {
        model.editor === editor && !editor.suspended && !editor.hasConflict && !model.busy && !model.syncing
    }

    private func matches(_ note: Note, store: VaultOperations) -> Bool {
        canRead && model.operations === store && !editor.needsSaveBeforeCreation &&
            editor.note.path.utf8.elementsEqual(note.path.utf8) && editor.source.utf8.elementsEqual(note.source.utf8)
    }
}
