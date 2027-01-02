import SwiftUI

struct PrimaryListSettings: View {
    let scope: CollectionScope

    var body: some View {
        NavigationStack { PrimaryListDestination(scope: scope) }
    }
}

/// Settings already has a navigation stack. A sheet anchored to a lazy Form section
/// can disappear as the presenting row leaves the visible area.
struct PrimaryListDestination: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let scope: CollectionScope

    var body: some View {
        if let vault = model.active {
            if model.vaultPreferencesUnavailable {
                Form { VaultPreferenceRecovery(vault: vault) }
                    .navigationTitle(tr("mobile.native.listSettings"))
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button(tr("common.cancel")) { dismiss() }
                        }
                    }
            } else {
                PrimaryListForm(vault: vault, scope: scope, original: model.listPreferences,
                                exclusions: model.assetExclusions)
                    .id(vault.id)
            }
        }
    }
}

private struct PrimaryListForm: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var exclusions: String
    @State private var draft: PrimaryListDraft
    @State private var original: VaultListPreferences
    @State private var available = [String]()
    let vault: Vault

    init(vault: Vault, scope: CollectionScope, original: VaultListPreferences, exclusions: AssetExclusions) {
        _exclusions = State(initialValue: exclusions.text)
        self.vault = vault
        _original = State(initialValue: original)
        _draft = State(initialValue: original.draft(for: scope))
    }

    private var listChanged: Bool { draft != original.draft(for: draft.scope) }
    private var changed: Bool {
        listChanged || (draft.scope == .all && AssetExclusions(exclusions) != model.assetExclusions)
    }

    private var title: String {
        if model.presented == .settings { return tr("mobile.native.vaultContent") }
        let key = draft.scope == .all ? "customizeAllColumns" : "customizeInboxColumns"
        return tr("noteList.properties." + key)
    }

    var body: some View {
        Form {
            Section {
                NavigationLink {
                    DisplayFields(selection: $draft.fields, fields: available)
                } label: {
                    LabeledContent(tr("noteList.properties.showInNoteList")) {
                        Text(draft.fields.count, format: .number)
                    }
                }
                .accessibilityIdentifier("primaryList.fields")
                if !draft.fields.isEmpty {
                    Button(tr("noteList.bulk.clear")) { draft.fields = [] }
                        .accessibilityIdentifier("primaryList.reset")
                }
            }
            if draft.scope == .all {
                visibility
                FileExclusionSettings(text: $exclusions, files: $draft.files)
            }
            if let failure = model.failed { Text(tr(failure)).foregroundStyle(.red) }
        }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { actions }
        .interactiveDismissDisabled(changed || model.busy)
        .task {
            let notes = model.library.notes
            let current = draft.fields
            available = await Task.detached(priority: .userInitiated) {
                Self.choices(notes, including: current)
            }.value
        }
    }

    private var visibility: some View {
        Section(tr("settings.allNotesVisibility.title")) {
            Toggle(tr("settings.allNotesVisibility.images"), isOn: $draft.files.images)
                .accessibilityIdentifier("primaryList.images")
            Toggle(tr("settings.allNotesVisibility.pdfs"), isOn: $draft.files.pdfs)
                .accessibilityIdentifier("primaryList.pdfs")
            Toggle(tr("settings.allNotesVisibility.unsupported"), isOn: $draft.files.unsupported)
                .accessibilityIdentifier("primaryList.unsupported")
        }
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel")) { dismiss() }.disabled(model.busy)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(tr("common.save"), action: save)
            .disabled(!changed || model.busy || model.syncing)
            .accessibilityIdentifier("primaryList.save")
        }
    }

    private func save() {
        guard model.active == vault else { return }
        let rules = AssetExclusions(exclusions)
        let complete: @MainActor () -> Void = {
            guard model.active == vault else { return }
            if draft.scope == .all, rules != model.assetExclusions {
                rules.save(in: vault.id)
                model.assetExclusions = rules
                model.state.telemetry.capture(.setting(.fileExclusions))
            }
            dismiss()
        }
        guard listChanged else { return complete() }
        model.saveListPreferences(draft, replacing: original, vault: vault, completion: complete)
    }

    nonisolated private static func choices(_ notes: [Note], including selected: [String]) -> [String] {
        let custom = notes.reduce(into: Set<String>()) { keys, note in
            keys.formUnion(note.fields.keys.filter { !$0.hasPrefix("_") })
        }
        let builtin = ["type", "status", "tags", "title", "filename", "favorite", "body"]
        let sorted = custom.sorted { $0.localizedStandardCompare($1) == .orderedAscending }
        return VaultListPreferences.normalized(selected + builtin + sorted)
    }
}

extension Workspace {
    func loadListPreferences() {
        listPreferences = VaultListPreferences()
        assetExclusions = active.map { AssetExclusions.load(from: $0.id) } ?? AssetExclusions()
        guard let active else { return }
        do {
            listPreferences = try VaultListStore(home: home, root: active.root).read()
        } catch {
            failed = "mobile.settings.loadFailed"
        }
    }

    func saveListPreferences(
        _ draft: PrimaryListDraft, replacing original: VaultListPreferences,
        vault: Vault, completion: @escaping @MainActor () -> Void
    ) {
        persistPreferences(in: vault, replacing: original, update: {
            try original.applying(draft)
        }, completion: completion)
    }

    func saveDefaultNoteWidth(_ width: NoteWidth, in vault: Vault) {
        let original = listPreferences
        guard width != (original.defaultNoteWidth ?? .normal) else { return }
        persistPreferences(in: vault, replacing: original, update: {
            try original.applying(defaultNoteWidth: width)
        })
    }

    func saveDisplayMode(_ edit: PropertyDisplayEdit, in vault: Vault) {
        let original = listPreferences
        guard edit.changes(original) else { return }
        persistPreferences(in: vault, replacing: original, update: {
            try original.applying(edit)
        })
    }

    func recoverPreferences(
        _ selection: LegacyPreferenceChoice, in vault: Vault, completion: @escaping @MainActor () -> Void
    ) {
        let original = listPreferences
        let store = VaultListStore(home: home, root: vault.root)
        persistPreferences(in: vault, replacing: original, update: {
            try await ReaderWork.run { try store.copying(selection, into: original) }
        }, completion: { [self] in
            state.telemetry.capture(.preferencesRecovered)
            completion()
        })
    }

    private func persistPreferences(
        in vault: Vault, replacing original: VaultListPreferences,
        update: @escaping @Sendable () async throws -> VaultListPreferences,
        completion: @escaping @MainActor () -> Void = {}
    ) {
        guard active == vault, !vaultPreferencesUnavailable, !syncing, let operations else { return }
        perform("mobile.settings.saveFailed") { [self] in
            guard active?.id == vault.id else { return }
            let updated = try await update()
            guard active == vault else { return }
            try await recoverOperations()
            lastOperation = try await operations.customize(from: original, to: updated)
            loadListPreferences()
            completion()
        }
    }
}
