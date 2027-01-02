import SwiftUI

struct SettingsPanel: View {
    @Environment(ReleaseChecks.self) private var releases: ReleaseChecks?
    @Environment(Workspace.self) private var model

    @State private var choices: [LegacyPreferenceChoice] = []

    private var tablet: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    private var recoveryTarget: Vault? {
        guard !model.vaultPreferencesUnavailable, model.listPreferences.source == nil else { return nil }
        return model.active
    }

    var body: some View {
        let build = SupportBuild.installed
        Form {
            SettingsRecoverySection()
            HostedAccountSection().settingsRows()
            vaultSection.settingsRows()
            ListAppearanceSettings().settingsRows()
            if tablet { WorkspaceSettingsLinks().settingsRows() }
            Section {
                DefaultNoteWidthPicker()
            } footer: {
                if model.active != nil {
                    Text(tr(model.vaultPreferencesUnavailable
                            ? "mobile.settings.loadFailed" : "settings.noteWidth.defaultDescription"))
                }
            }
            Section {
                Toggle(isOn: model.state.binding(\.autoRename)) {
                    SettingsLabel(tr("settings.titles.autoRename"), "pencil-simple", .purple)
                }
                .disabled(!model.state.loaded || model.state.saving)
                .accessibilityIdentifier("settings.autoRename")
            }
            if !tablet { WorkspaceSettingsLinks().settingsRows() }
            Section {
                Picker(selection: model.state.binding(\.updateChannel)) {
                    Text(tr("settings.releaseStable")).tag(MobileSettings.Channel.stable)
                    Text(tr("settings.releaseAlpha")).tag(MobileSettings.Channel.alpha)
                } label: {
                    SettingsLabel(tr("settings.releaseChannel"), "git-branch", .orange)
                }
                .disabled(!model.state.loaded || model.state.saving || model.busy)
                .accessibilityIdentifier("settings.releaseChannel")
                if let releases {
                    ReleasePanel(checks: releases).disabled(!model.state.loaded || model.state.saving)
                }
                #if DEBUG && targetEnvironment(simulator)
                if UpdateRehearsal.enabled { UpdateRehearsal() }
                #endif
            } footer: {
                if let releases {
                    ReleaseStatus(checks: releases, channel: model.state.settings.updateChannel)
                } else if build.channel == nil {
                    Text(tr("mobile.native.buildDelivery"))
                }
            }
            SupportSettings(build: build).settingsRows()
            Section {
                SettingsBuildRows(build: build)
            } header: {
                SettingsHeading(tr("mobile.updates.embedded"))
            } footer: {
                if releases == nil {
                    Text(tr(build.channel == nil ? "mobile.updates.disabled" : "mobile.native.buildDelivery"))
                        .accessibilityIdentifier("settings-update-status")
                }
            }
        }
        .disabled(model.preparingUpdate)
        .presentationBackground(Color(uiColor: .systemGroupedBackground))
        .environment(\.defaultMinListRowHeight, tablet ? 49 : 46)
        .listSectionSpacing(12)
        .navigationTitle(tr("settings.title"))
        .task(id: recoveryTarget) {
            choices = []
            guard let vault = recoveryTarget else { return }
            let store = VaultListStore(home: model.home, root: vault.root)
            let saved = try? await ReaderWork.run { try store.legacyChoices() }
            guard !Task.isCancelled, vault == recoveryTarget else { return }
            choices = saved ?? []
        }
    }

    private var vaultSection: some View {
        Section {
            NavigationLink { VaultManager() } label: {
                LabeledContent {
                    if let vault = model.active { Text(verbatim: vault.label).lineLimit(2) }
                } label: {
                    SettingsLabel(tr("mobile.native.activeVault"), "stack", .accentColor)
                }
            }
            .accessibilityIdentifier("settings.vaults")
            MarkdownImportLink(settings: true)
            NavigationLink { SyncPanel() } label: {
                LabeledContent {
                    Text(model.syncStatus)
                } label: {
                    SettingsLabel(tr("mobile.sync.action"), "cloud-check", .blue)
                }
            }
            .accessibilityIdentifier("settings.sync")
            if model.gitVault && model.gitReview == nil {
                Toggle(isOn: model.state.binding(\.autoGit)) {
                    SettingsLabel(tr("settings.autogit.enable"), "git-branch", .teal)
                }
                .disabled(model.busy || !model.state.loaded || model.state.saving)
                .accessibilityIdentifier("settings.automaticGit")
            }
            if let vault = recoveryTarget, !choices.isEmpty {
                NavigationLink {
                    LegacyPreferencePicker(vault: vault, choices: choices)
                } label: {
                    SettingsLabel(tr("mobile.native.recoverSettings"), "clock-counter-clockwise", .orange)
                }
                .accessibilityIdentifier("settings.recover")
            }
        } header: {
            SettingsHeading(tr("settings.workspaces.title"))
        } footer: {
            if model.gitVault && model.state.automaticGitEnabled {
                Text(tr("mobile.settings.autoGitForeground"))
            }
        }
    }
}
