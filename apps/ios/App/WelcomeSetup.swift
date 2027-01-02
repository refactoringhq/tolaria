import SwiftUI
import UniformTypeIdentifiers

/// Every row routes through the same creation, import, and vault-switch paths
/// as Settings. Browsing these choices never creates or replaces a vault.
struct WelcomeSetup: View {
    @Environment(Workspace.self) private var model
    @State private var folder = DocumentPickerSession<Vault>()

    private var starter: Vault? { model.catalog.vaults.first { $0.id == "getting-started" } }

    var body: some View {
        List {
            heading
            Section {
                NavigationLink { CreateVault() } label: {
                    choice(title: tr("mobile.native.startFresh"), hint: tr("mobile.native.emptyLocalVault"),
                           icon: "folder-plus", tint: .blue)
                }
                .accessibilityIdentifier("welcome.create")
                if let active = model.active {
                    Button {
                        model.presented = nil
                        model.show(.all)
                    } label: {
                        choice(title: tr("sidebar.nav.allNotes"), hint: active.label, icon: "notebook", tint: .purple)
                    }
                    .accessibilityIdentifier("welcome.openVault")
                }
            }
            if let starter {
                Section {
                    Button { openGuide(starter) } label: {
                        choice(title: starter.label, hint: tr("mobile.native.starterHint"),
                               icon: "book-open", tint: .teal)
                    }
                    .accessibilityIdentifier("welcome.guide")
                }
            }
            existingNotes
        }
        .listStyle(.insetGrouped)
        .contentMargins(.top, 8, for: .scrollContent)
        .listSectionSpacing(14)
        .disabled(!model.canApplySelection)
        .navigationTitle(tr("mobile.native.getStarted"))
        .defersVaultChange(while: folder.origin != nil)
        .fileImporter(isPresented: $folder.presented, allowedContentTypes: [.folder],
                      allowsMultipleSelection: false) { result in
            guard let origin = folder.finish(), origin == model.active else { return }
            model.receiveFolder(FileSelection(result))
        } onCancellation: {
            folder.cancel()
        }
    }

    private var heading: some View {
        VStack(spacing: 12) {
            TolariaEmblem(icon: "books")
            Text(tr("mobile.native.chooseVault"))
                .font(.custom("InterTight-Bold", size: 28, relativeTo: .title))
                .accessibilityAddTraits(.isHeader)
            Text(tr("mobile.native.chooseVaultHint"))
                .font(.custom("InterVariable-Text", size: 15, relativeTo: .body))
                .foregroundStyle(.secondary)
                .lineSpacing(4)
                .frame(maxWidth: 280)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .listRowBackground(Color.clear)
        .listRowSeparator(.hidden)
    }

    private var existingNotes: some View {
        Section {
            MarkdownImportLink(settings: true)
            Button {
                if let active = model.active { folder.open(active) }
            } label: {
                SettingsLabel(tr("status.vault.openLocal"), "folder-open", .blue)
            }
            .foregroundStyle(.primary)
            .accessibilityIdentifier("welcome.folder")
            NavigationLink { GitHubPanel() } label: {
                SettingsLabel(tr("mobile.vaults.github"), "github-logo", .gray)
            }
            .accessibilityIdentifier("welcome.connect")
            NavigationLink { VaultManager() } label: {
                SettingsLabel(tr("workspace.manager.title"), "stack", .purple)
            }
            .accessibilityIdentifier("welcome.manage")
        } header: {
            SettingsHeading(tr("mobile.native.bringNotes"))
        } footer: {
            Text(tr("mobile.vaults.folderOpenHint"))
        }
        .settingsRows()
    }

    private func choice(title: String, hint: String, icon: String, tint: Color) -> some View {
        HStack(spacing: 11) {
            PhosphorMark(icon, size: 18, filled: true)
                .foregroundStyle(.white)
                .frame(width: 28, height: 28)
                .background(tint, in: RoundedRectangle(cornerRadius: 8))
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: title)
                    .font(.custom("InterVariable-Text", size: 16, relativeTo: .body))
                    .foregroundStyle(.primary)
                Text(hint).font(.footnote).foregroundStyle(.secondary)
            }
        }
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
        .foregroundStyle(.primary)
    }

    private func openGuide(_ vault: Vault) {
        if vault != model.active {
            model.selectVault(vault)
        } else if let note = model.library["get-familiar-with-tolaria.md"], !note.archived {
            model.presented = nil
            model.open(note)
        } else {
            model.presented = nil
            model.show(.all)
        }
    }
}
