import SwiftUI
import UniformTypeIdentifiers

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
            if model.catalog.vaults.isEmpty {
                Section {
                    TolariaEmptyState(tr("mobile.native.emptyVaultsTitle"), phosphor: "folder", tint: .accentColor,
                                      description: Text(tr("mobile.native.emptyVaultsBody")))
                }
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            } else {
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
                                    if vault == model.active { Image(phosphor: "check") }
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
            }
            Section {
                NavigationLink { GitHubPanel() } label: {
                    vaultAction("mobile.vaults.github", icon: "github-logo")
                }
                .accessibilityIdentifier("vault.github")
                NavigationLink { CreateVault() } label: {
                    vaultAction("status.vault.createEmpty", icon: "plus")
                }
                MarkdownImportLink()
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
        Button(tr("workspace.manager.alias"), phosphor: "pencil") {
            alias = vault.linkBase
            aliasTarget = vault
        }
        .tint(.indigo)
        Button(tr("status.vault.removeConfirmAction"), phosphor: "minus-circle", role: .destructive) {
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

    var body: some View {
        Button {
            model.presented = model.remoteVault ? .sync : .vaults
        } label: {
            Label(tr("mobile.sync.action"), phosphor: model.syncNeedsAttention ? "warning-circle" : "arrows-clockwise")
        }
        .accessibilityValue(model.syncStatus)
        .accessibilityIdentifier("sidebar.sync")
    }
}

extension Workspace {
    var syncPresentation: SyncPresentation {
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

    @State private var reconnect: FolderReconnectControls.Status = .ready

    private var comparing: Bool {
        !model.syncing && (model.gitReview != nil || model.review != nil)
    }

    var body: some View {
        Form {
            Section {
                if comparing {
                    comparisonDestination
                } else {
                    syncOverview
                    if model.remoteVault { history }
                }
            }
            if model.syncing {
                OperationStatus()
                if model.gitVault { Button(tr("common.cancel")) { model.operation?.cancel() } }
            } else if model.gitVault {
                GitSyncControls(needsSignIn: model.syncPresentation == .authentication)
            } else if let review = model.review {
                let revision = model.reviewID
                ConflictComparison(files: review.files.map(ConflictComparison.File.init)) { choices in
                    guard model.reviewID == revision, !model.busy else { return }
                    model.synchronize(choices: choices.mapValues(\.rawValue))
                }
                .disabled(model.busy || reconnect == .checking)
                .id(revision)
            } else if model.linked {
                Section {
                    Button(tr("status.sync.now"), phosphor: "arrows-clockwise") { model.synchronize() }
                        .disabled(model.busy || reconnect == .checking)
                } footer: {
                    if !model.syncNeedsAttention { Text(tr("mobile.vaults.folderLinked")) }
                }
            }
            if model.linked, !model.gitVault, !model.syncing, let vault = model.active, let store = model.store {
                FolderReconnectControls(status: $reconnect, vault: vault, store: store).id(vault)
            }
            NavigationLink(tr("status.vault.manageWorkspaces")) { VaultManager() }
                .disabled(reconnect == .checking)
        }
        .defersVaultChange(while: model.linked && !model.gitVault)
        .onChange(of: model.active) { reconnect = .ready }
        .onChange(of: model.syncing) { reconnect = .ready }
        .navigationTitle(tr(comparing ? "mobile.sync.review" : "mobile.sync.action"))
        // Settings can present this panel without changing the root sheet.
        .onChange(of: model.conflicts.pending, initial: true) { _, notice in
            if let notice { model.conflicts.dismiss(notice) }
        }
    }

    private var syncOverview: some View {
        VStack(spacing: 8) {
            TolariaEmblem(icon: syncVisual.icon, tint: syncVisual.tint)
            if !accessRestored {
                Text(model.syncStatus)
                    .font(.headline)
                    .multilineTextAlignment(.center)
            }
            Text(verbatim: model.active?.label ?? tr("menu.vault"))
                .font(.subheadline)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
    }

    private var accessRestored: Bool {
        reconnect == .restored && model.linked && model.syncPresentation == .failed
    }

    private var syncVisual: (icon: String, tint: Color) {
        if accessRestored { return ("folder-open", .accentColor) }
        if model.syncing { return ("arrows-clockwise", .accentColor) }
        guard model.remoteVault else { return ("folder", .accentColor) }
        if model.syncPresentation == .conflict || model.syncPresentation == .authentication {
            return ("warning-circle", .red)
        }
        if model.syncNeedsAttention { return ("cloud-warning", .orange) }
        return ("cloud-check", .green)
    }

    private var destination: some View {
        Label(model.active?.label ?? tr("menu.vault"), phosphor: "folder")
    }

    private var comparisonDestination: some View {
        let service = Text(tr(model.gitVault ? "mobile.vaults.github" : "mobile.sync.folderDestination"))
        return ViewThatFits(in: .horizontal) {
            HStack {
                destination.fixedSize()
                Spacer()
                service.foregroundStyle(.secondary).fixedSize()
            }
            Label {
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: model.active?.label ?? tr("menu.vault"))
                    service.font(.subheadline).foregroundStyle(.secondary)
                }
            } icon: { Image(phosphor: "folder") }
        }
    }

    @ViewBuilder private var history: some View {
        if let remote = model.active?.repositoryURL {
            let path = remote.pathComponents.dropFirst().joined(separator: "/")
            let name = path.hasSuffix(".git") ? String(path.dropLast(4)) : path
            Label {
                Text(verbatim: name).fixedSize(horizontal: false, vertical: true)
            } icon: {
                PhosphorMark("github-logo").foregroundStyle(.secondary)
            }
            .labelStyle(InspectorLabelStyle())
        } else {
            Text(tr("mobile.sync.folderDestination"))
        }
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
