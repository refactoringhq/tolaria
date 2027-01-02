import SwiftUI

struct SupportSettings: View {
    let build: SupportBuild
    @State private var draft = ""

    var body: some View {
        Section {
            NavigationLink { PrivacySettings() } label: {
                SettingsLabel(tr("mobile.native.privacy"), "shield-check", .green)
            }
            .accessibilityIdentifier("settings.privacy")
            ShortcutSettingsLink()
            NavigationLink { SupportHelp(draft: $draft, build: build) } label: {
                SettingsLabel(tr("mobile.native.helpFeedback"), "question", .blue)
            }
            .accessibilityIdentifier("settings.help")
            AboutLink(build: build)
        } header: {
            SettingsHeading(tr("mobile.native.support"))
        }
    }
}

private struct AboutLink: View {
    let build: SupportBuild

    var body: some View {
        NavigationLink { AboutTolaria(build: build) } label: {
            SettingsLabel(tr("mobile.native.aboutTolaria"), "info", .gray)
        }
        .accessibilityIdentifier("settings.about")
    }
}

private struct SupportHelp: View {
    @Environment(Workspace.self) private var model
    @Binding var draft: String
    let build: SupportBuild

    var body: some View {
        List {
            Section {
                Button {
                    model.presented = nil
                    model.welcomeStep = .welcome
                } label: {
                    SettingsLabel(tr("mobile.native.welcomeTour"), "compass", .blue)
                }
                .foregroundStyle(.primary)
                .accessibilityIdentifier("settings.welcomeTour")
                ShortcutSettingsLink()
                NavigationLink { SyncPanel() } label: {
                    SettingsLabel(tr("mobile.sync.action"), "arrows-clockwise", .orange)
                }
                .accessibilityIdentifier("help.sync")
            }
            Section {
                NavigationLink { FeedbackEditor(text: $draft) } label: {
                    SettingsLabel(tr("mobile.native.draftFeedback"), "chat-circle-text", .green)
                }
                .accessibilityIdentifier("settings.feedback")
                AboutLink(build: build)
            }
        }
        .navigationTitle(tr("mobile.native.helpFeedback"))
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct PrivacySettings: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        Form {
            SettingsRecoverySection()
            Section {
                Toggle(isOn: model.state.binding(\.analytics)) {
                    SettingsLabel(tr("settings.privacy.analytics"), "chart-bar", .purple)
                }
                .accessibilityIdentifier("privacy.analytics")
                .disabled(!model.state.telemetry.usageAvailable && !model.state.settings.analytics)
                Toggle(isOn: model.state.binding(\.crashReporting)) {
                    SettingsLabel(tr("settings.privacy.crashReporting"), "shield-check", .green)
                }
                .accessibilityIdentifier("privacy.crashes")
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
        }
        .disabled(model.preparingUpdate)
        .navigationTitle(tr("mobile.native.privacy"))
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct SettingsRecoverySection: View {
    @Environment(Workspace.self) private var model

    var body: some View {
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
}
