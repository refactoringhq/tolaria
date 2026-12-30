import SwiftUI

struct SettingsPanel: View {
    @Environment(ReleaseChecks.self) private var releases: ReleaseChecks?
    @Environment(Workspace.self) private var model

    @State private var choices: [LegacyPreferenceChoice] = []

    private var recoveryTarget: Vault? {
        guard !model.vaultPreferencesUnavailable, model.listPreferences.source == nil else { return nil }
        return model.active
    }

    var body: some View {
        Form {
            recoverySection
            Section {
                Picker(selection: model.state.binding(\.theme)) {
                    Text(tr("settings.theme.system")).tag(MobileSettings.Theme.system)
                    Text(tr("settings.theme.light")).tag(MobileSettings.Theme.light)
                    Text(tr("settings.theme.dark")).tag(MobileSettings.Theme.dark)
                } label: {
                    SettingsLabel(tr("settings.appearance.title"), "palette", .indigo)
                }
                .disabled(!model.state.loaded || model.state.saving)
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
            Section {
                NavigationLink { VaultManager() } label: {
                    SettingsLabel(tr("settings.workspaces.title"), "folder", .blue)
                }
                if let vault = recoveryTarget, !choices.isEmpty {
                    NavigationLink {
                        LegacyPreferencePicker(vault: vault, choices: choices)
                    } label: {
                        SettingsLabel(tr("mobile.native.recoverSettings"), "clock-counter-clockwise", .orange)
                    }
                    .accessibilityIdentifier("settings.recover")
                }
                NavigationLink { SyncPanel() } label: {
                    SettingsLabel(tr("mobile.sync.action"), "cloud-check", .cyan)
                }
                Button {
                    model.presented = nil
                    model.welcomeStep = .welcome
                } label: {
                    SettingsLabel(tr("mobile.native.welcomeTour"), "sparkle", .blue)
                }
                .foregroundStyle(.primary)
                .accessibilityIdentifier("settings.welcomeTour")
            }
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
                } else if runningChannel == nil {
                    Text(tr("mobile.native.buildDelivery"))
                }
            }
            Section {
                Toggle(isOn: model.state.binding(\.analytics)) {
                    SettingsLabel(tr("settings.privacy.analytics"), "chart-bar", .green)
                }
                    .disabled(!model.state.telemetry.usageAvailable && !model.state.settings.analytics)
                Toggle(isOn: model.state.binding(\.crashReporting)) {
                    SettingsLabel(tr("settings.privacy.crashReporting"), "bug", .red)
                }
                    .disabled(!model.state.telemetry.crashesAvailable && !model.state.settings.crashReporting)
            } header: {
                Text(tr("settings.privacy.title"))
            } footer: {
                if !model.state.telemetry.usageAvailable && !model.state.telemetry.crashesAvailable {
                    Text(tr("mobile.native.unavailableTelemetry"))
                } else {
                    Text(tr("settings.privacy.description"))
                }
            }
            .disabled(!model.state.loaded || model.state.saving)
            buildDetails
        }
        .disabled(model.preparingUpdate)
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

    @ViewBuilder private var recoverySection: some View {
        if let failure = model.state.failure {
            Section {
                Text(tr(failure.message)).foregroundStyle(.secondary)
                Button(tr("pulse.retry")) {
                    Task { await model.state.retry(failure) }
                }
                .disabled(model.busy || model.state.saving)
            }
        }
    }

    private var buildDetails: some View {
        Section {
            SettingsLabel(build, "package", .gray)
                .textSelection(.enabled)
                .accessibilityIdentifier("settings-update-build")
            SettingsLabel(installed, "info", .blue)
                .accessibilityIdentifier("settings-update-running")
            SettingsLabel(tr("mobile.updates.runtime").replacingOccurrences(of: "{runtime}", with: runtime),
                          "device-mobile", .teal)
                .accessibilityIdentifier("settings-update-runtime")
        } header: {
            Text(tr("mobile.updates.embedded"))
        } footer: {
            if releases == nil {
                Text(tr(runningChannel == nil ? "mobile.updates.disabled" : "mobile.native.buildDelivery"))
                    .accessibilityIdentifier("settings-update-status")
            }
        }
    }

    private var runtime: String {
        let device = UIDevice.current
        let platform = device.userInterfaceIdiom == .pad ? "iPadOS" : device.systemName
        return "\(platform) \(device.systemVersion)"
    }

    private var runningChannel: MobileSettings.Channel? {
        guard let value = Bundle.main.infoDictionary?["TolariaReleaseChannel"] as? String else { return nil }
        return MobileSettings.Channel(rawValue: value)
    }

    private var installed: String {
        let info = Bundle.main.infoDictionary ?? [:]
        guard let channel = runningChannel else { return tr("mobile.native.development") }
        let name = tr(channel == .stable ? "settings.releaseStable" : "settings.releaseAlpha")
        let distribution = info["TolariaDistribution"] as? String
        let platforms = ["store": "App Store", "testflight": "TestFlight"]
        let destination = platforms[distribution ?? ""] ?? tr("mobile.native.development")
        return tr("mobile.updates.running").replacingOccurrences(of: "{channel}", with: name)
            .replacingOccurrences(of: "{update}", with: destination)
    }

    private var build: String {
        let info = Bundle.main.infoDictionary ?? [:]
        let version = info["CFBundleShortVersionString"] as? String ?? tr("mobile.updates.unknown")
        let number = info["CFBundleVersion"] as? String ?? tr("mobile.updates.unknown")
        return tr("mobile.updates.nativeBuild")
            .replacingOccurrences(of: "{version}", with: version)
            .replacingOccurrences(of: "{build}", with: number)
    }
}
