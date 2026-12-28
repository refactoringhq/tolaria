import SwiftUI

struct LegacyPreferencePicker: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let vault: Vault
    let choices: [LegacyPreferenceChoice]

    var body: some View {
        Form {
            Section {
                Text(tr("mobile.native.reviewSettings").replacingOccurrences(of: "{name}", with: vault.label))
                    .foregroundStyle(.secondary)
                    .font(.callout)
            }
            ForEach(choices) { choice in
                Section {
                    LegacyPreferenceSummary(settings: choice.preferences)
                    Button {
                        model.recoverPreferences(choice, in: vault) { dismiss() }
                    } label: {
                        Label(tr("mobile.native.copySettings").replacingOccurrences(of: "{name}", with: vault.label),
                              phosphor: "copy")
                    }
                    .disabled(model.busy || model.syncing || model.active != vault)
                    .accessibilityIdentifier("settings.copyPreferences")
                } header: {
                    Text(choice.modified.formatted(date: .abbreviated, time: .shortened))
                        .textCase(nil)
                }
            }
        }
        .navigationTitle(tr("mobile.native.recoverSettings"))
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct LegacyPreferenceSummary: View {
    let settings: VaultListPreferences

    var body: some View {
        fields(.inbox, "sidebar.nav.inbox")
        fields(.all, "sidebar.nav.allNotes")
        LabeledContent(tr("settings.noteWidth.default"), value: tr(
            settings.defaultNoteWidth == .wide ? "settings.noteWidth.wide" : "settings.noteWidth.normal"
        ))
        if !visibility.isEmpty {
            LabeledContent(tr("settings.allNotesVisibility.title"), value: visibility.formatted())
        }
        if !settings.displayModes.isEmpty {
            let modes = settings.displayModes.keys.sorted().compactMap { key in
                settings.displayModes[key].map { key + " · " + $0.label }
            }
            LabeledContent(tr("inspector.title.properties"), value: modes.joined(separator: "\n"))
        }
    }

    private func fields(_ scope: CollectionScope, _ key: String) -> some View {
        let names = settings.fields(for: scope)
        return LabeledContent(tr(key), value: names.isEmpty ? tr("inspector.properties.none") : names.formatted())
    }

    private var visibility: [String] {
        var labels = [String]()
        if settings.files.images { labels.append(tr("settings.allNotesVisibility.images")) }
        if settings.files.pdfs { labels.append(tr("settings.allNotesVisibility.pdfs")) }
        if settings.files.unsupported { labels.append(tr("settings.allNotesVisibility.unsupported")) }
        return labels
    }
}
