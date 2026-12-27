import SwiftUI
import UniformTypeIdentifiers

struct SettingsPanel: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        Form {
            recoverySection
            Section(tr("settings.appearance.title")) {
                Picker(tr("settings.theme.label"), selection: model.state.binding(\.theme)) {
                    Text(tr("settings.theme.system")).tag(MobileSettings.Theme.system)
                    Text(tr("settings.theme.light")).tag(MobileSettings.Theme.light)
                    Text(tr("settings.theme.dark")).tag(MobileSettings.Theme.dark)
                }
                .pickerStyle(.segmented)
                .disabled(!model.state.loaded || model.state.saving)
            }
            DefaultNoteWidthPicker()
            Section {
                NavigationLink { VaultManager() } label: {
                    Label(tr("settings.workspaces.title"), systemImage: "folder")
                }
                NavigationLink { SyncPanel() } label: {
                    Label(tr("mobile.sync.action"), systemImage: "arrow.triangle.2.circlepath")
                }
            }
            Section {
                Picker(tr("settings.releaseChannel"), selection: model.state.binding(\.updateChannel)) {
                    Text(tr("settings.releaseStable")).tag(MobileSettings.Channel.stable)
                    Text(tr("settings.releaseAlpha")).tag(MobileSettings.Channel.alpha)
                }
                .disabled(!model.state.loaded || model.state.saving || model.busy)
                .accessibilityIdentifier("settings.releaseChannel")
                #if DEBUG && targetEnvironment(simulator)
                if UpdateRehearsal.enabled { UpdateRehearsal() }
                #endif
            } header: {
                Text(tr("settings.releaseChannel"))
            } footer: {
                if runningChannel == nil { Text(tr("mobile.native.buildDelivery")) }
            }
            Section {
                Toggle(tr("settings.privacy.analytics"), isOn: model.state.binding(\.analytics))
                    .disabled(!model.state.telemetry.usageAvailable && !model.state.settings.analytics)
                Toggle(tr("settings.privacy.crashReporting"), isOn: model.state.binding(\.crashReporting))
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
            Text(build)
                .textSelection(.enabled)
                .accessibilityIdentifier("settings-update-build")
            Text(installed)
                .accessibilityIdentifier("settings-update-running")
            Text(tr("mobile.updates.runtime").replacingOccurrences(of: "{runtime}", with: runtime))
                .accessibilityIdentifier("settings-update-runtime")
        } header: {
            Text(tr("mobile.updates.embedded"))
        } footer: {
            Text(tr(runningChannel == nil ? "mobile.updates.disabled" : "mobile.native.buildDelivery"))
                .accessibilityIdentifier("settings-update-status")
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

struct VaultManager: View {
    @Environment(Workspace.self) private var model
    private func vaultAction(_ key: String, icon: String) -> some View {
        Label { Text(tr(key)) } icon: { PhosphorMark(icon).foregroundStyle(.tint) }
            .labelStyle(InspectorLabelStyle())
    }

    private struct FolderOrigin { let vault: Vault? }
    @State private var folder = DocumentPickerSession<FolderOrigin>()
    @State private var aliasTarget: Vault?
    @State private var removalTarget: Vault?
    @State private var checkout: Vault?
    @State private var alias = ""

    var body: some View {
        let links = VaultLinks(model.catalog.vaults)
        List {
            Section {
                ForEach(model.catalog.vaults) { vault in
                    Button { model.selectVault(vault) } label: {
                        Label {
                            HStack {
                                VStack(alignment: .leading) {
                                    Text(vault.label).foregroundStyle(.primary)
                                    Text(links.slug(for: vault)).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                if vault == model.active { Image(systemName: "checkmark") }
                            }
                        } icon: {
                            PhosphorMark(vault.repositoryURL == nil ? "folder" : "git-branch")
                        }
                        .labelStyle(InspectorLabelStyle())
                    }
                    .accessibilityAddTraits(vault == model.active ? .isSelected : [])
                    .contextMenu { actions(vault) }
                    .swipeActions(allowsFullSwipe: false) { actions(vault) }
                }
            } header: { Text(tr("status.vault.availableHeader")) }
            Section {
                NavigationLink { GitHubPanel() } label: {
                    vaultAction("mobile.vaults.github", icon: "github-logo")
                }
                .accessibilityIdentifier("vault.github")
                NavigationLink { CreateVault() } label: {
                    vaultAction("status.vault.createEmpty", icon: "plus")
                }
                Button {
                    folder.open(FolderOrigin(vault: model.active))
                } label: {
                    vaultAction("status.vault.openLocal", icon: "folder-plus")
                }
            } footer: { Text(tr("mobile.vaults.folderOpenHint")) }
        }
        .disabled(model.busy)
        .navigationTitle(tr("settings.workspaces.title"))
        .alert(tr("workspace.manager.alias"), isPresented: showAlias, presenting: aliasTarget) { vault in
            TextField(tr("workspace.manager.alias"), text: $alias)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
            Button(tr("common.cancel"), role: .cancel) {}
            Button(tr("common.save")) { model.setAlias(alias, for: vault) }
        }
        .alert(tr("status.vault.removeConfirmTitle"), isPresented: showRemoval, presenting: removalTarget) { vault in
            Button(tr("common.cancel"), role: .cancel) {}
            Button(tr("status.vault.removeConfirmAction"), role: .destructive) { model.forget(vault) }
        } message: { vault in
            Text(tr("status.vault.removeConfirmMessage").replacingOccurrences(of: "{label}", with: vault.label))
        }
        .sheet(item: $checkout) { vault in
            NavigationStack { CheckoutRemoval(vault: vault) }
        }
        .defersVaultChange(while: folder.origin != nil || checkout != nil || removalTarget != nil)
        .fileImporter(isPresented: $folder.presented, allowedContentTypes: [.folder],
                      allowsMultipleSelection: false) { result in
            guard let origin = folder.finish(), origin.vault == model.active else { return }
            model.receiveFolder(FileSelection(result))
        } onCancellation: {
            folder.cancel()
        }
    }

    @ViewBuilder private func actions(_ vault: Vault) -> some View {
        Button(tr("workspace.manager.alias"), systemImage: "pencil") {
            alias = vault.linkBase
            aliasTarget = vault
        }
        .tint(.indigo)
        Button(tr("status.vault.removeConfirmAction"), systemImage: "minus.circle", role: .destructive) {
            if vault.repositoryURL != nil || LocalCopyApproval.eligible(vault) {
                checkout = vault
            } else {
                removalTarget = vault
            }
        }
    }

    private var showAlias: Binding<Bool> {
        Binding(get: { aliasTarget != nil }, set: { if !$0 { aliasTarget = nil } })
    }

    private var showRemoval: Binding<Bool> {
        Binding(get: { removalTarget != nil }, set: { if !$0 { removalTarget = nil } })
    }
}

struct CreateVault: View {
    @Environment(Workspace.self) private var model
    @State private var name = ""

    var body: some View {
        Form {
            TextField(tr("settings.workspaces.name"), text: $name)
                .textInputAutocapitalization(.words)
            Button(tr("common.create")) { model.createVault(name: name) }
                .disabled(!valid)
        }
        .navigationTitle(tr("status.vault.createEmpty"))
        .releaseNoteKeyboard(model.editor)
    }

    private var valid: Bool { !model.busy && !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
}

struct SyncButton: View {
    @Environment(Workspace.self) private var model
    var minimumIconWidth: CGFloat = 44

    var body: some View {
        Button {
            model.presented = model.remoteVault ? .sync : .vaults
        } label: {
            ZStack {
                if model.syncing {
                    ProgressView()
                } else {
                    let state = model.remoteVault ? model.syncPresentation : .localOnly
                    PhosphorMark(state.iconName, size: 25)
                        .foregroundStyle(model.syncNeedsAttention ? Color.orange : Color.primary)
                        .contentTransition(.opacity)
                }
            }
            .frame(minWidth: minimumIconWidth, minHeight: 44)
            .contentShape(Rectangle())
        }
        .accessibilityLabel(tr("mobile.sync.action"))
        .accessibilityValue(model.syncStatus)
        .accessibilityIdentifier("sync.status")
    }

}

private extension SyncPresentation {
    var iconName: String {
        switch self {
        case .unavailable, .conflict, .failed, .saveFailed: "cloud-warning"
        case .localOnly: "cloud-slash"
        case .pending, .committed: "cloud-arrow-up"
        case .never: "cloud"
        case .synced: "cloud-check"
        }
    }
}

extension Workspace {
    fileprivate var syncPresentation: SyncPresentation {
        if review != nil || gitReview != nil { return .conflict }
        let stored = state.history.records[active?.id ?? ""]
        return .snapshot(stored, available: state.history.available)
    }

    fileprivate var syncNeedsAttention: Bool { remoteVault && syncPresentation.needsAttention }

    var syncStatus: String {
        if syncing { return tr("status.sync.syncing") }
        guard remoteVault else { return tr("mobile.vaults.localOnly") }
        if uploadReview?.vault == active?.id { return tr("mobile.native.privateFiles") }
        if linked && syncPresentation == .synced { return tr("mobile.vaults.folderSaved") }
        if linked && syncPresentation == .failed { return tr("mobile.vaults.folderUnavailable") }
        return tr(syncPresentation.rawValue)
    }
}

struct SyncPanel: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        Form {
            Section {
                Label(model.active?.label ?? tr("menu.vault"), systemImage: "folder")
                Text(model.syncStatus).font(.subheadline).foregroundStyle(.secondary)
                if model.remoteVault { history }
            }
            if model.syncing {
                OperationStatus()
                if model.gitVault { Button(tr("common.cancel")) { model.operation?.cancel() } }
            } else if model.gitVault {
                GitSyncControls()
            } else if let review = model.review {
                LinkedReviewForm(review: review).id(model.reviewID)
            } else if model.linked {
                Section {
                    Button(tr("status.sync.now"), systemImage: "arrow.triangle.2.circlepath") { model.synchronize() }
                        .disabled(model.busy)
                } footer: { Text(tr("mobile.vaults.folderLinked")) }
            }
            NavigationLink(tr("status.vault.manageWorkspaces")) { VaultManager() }
        }
        .navigationTitle(tr("mobile.sync.action"))
        // Settings can present this panel without changing the root sheet.
        .onChange(of: model.conflicts.pending, initial: true) { _, notice in
            if let notice { model.conflicts.dismiss(notice) }
        }
    }

    @ViewBuilder private var history: some View {
        Text(tr(model.gitVault ? "mobile.vaults.github" : "mobile.sync.folderDestination"))
        if model.state.history.failed {
            Button(tr("pulse.retry")) { Task { await model.state.history.restore() } }
                .disabled(model.busy)
        } else {
            if model.syncNeedsAttention, model.uploadReview == nil, let time = model.syncRecord.lastFailureAt {
                timestamp("mobile.sync.failedAt", date: Date(timeIntervalSince1970: time / 1000))
            }
            if let last = model.lastSync { timestamp("mobile.sync.lastSuccess", date: last) }
        }
    }

    private func timestamp(_ key: String, date: Date) -> some View {
        let time = date.formatted(date: .abbreviated, time: .shortened)
        return Text(tr(key).replacingOccurrences(of: "{time}", with: time)).font(.footnote).foregroundStyle(.secondary)
    }
}

private struct LinkedReviewForm: View {
    @Environment(Workspace.self) private var model
    @State private var choices: [String: String] = [:]
    let review: LinkedConflictReview

    var body: some View {
        ForEach(review.files, id: \.path) { file in
            Section(file.path) {
                preview(file.local, key: "mobile.sync.localVersion")
                preview(file.remote, key: "mobile.sync.remoteVersion")
                Picker(tr("mobile.sync.review"), selection: Binding(
                    get: { choices[file.path] ?? "" }, set: { choices[file.path] = $0 }
                )) {
                    Text(tr("mobile.sync.review")).tag("")
                    Text(tr("mobile.sync.localVersion")).tag("local")
                    Text(tr("mobile.sync.remoteVersion")).tag("remote")
                    Text(tr("mobile.sync.keepBoth")).tag("both")
                }
            }
        }
        Button(tr("mobile.sync.continue")) { model.synchronize(choices: choices) }
            .disabled(model.busy || review.files.contains { choices[$0.path, default: ""].isEmpty })
    }

    private func preview(_ version: LinkedConflictVersion, key: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(tr(key)).font(.headline)
            Text(version.kind == "text" ? version.text : tr("mobile.sync." + version.kind))
                .font(.system(.footnote, design: .monospaced)).textSelection(.enabled)
            if version.truncated { Text(tr("mobile.sync.previewTruncated")).font(.caption) }
        }
    }
}
