import SwiftUI

enum StartupFailure {
    case catalog
    case selection(Vault, conflict: StartupDraftConflict? = nil)

    var vault: Vault? {
        if case .selection(let vault, _) = self { return vault }
        return nil
    }

    var conflict: StartupDraftConflict? {
        if case .selection(_, let conflict) = self { return conflict }
        return nil
    }

    var title: String {
        guard let vault else { return tr("mobile.native.catalogTitle") }
        return tr("mobile.native.selectionTitle").replacingOccurrences(of: "{label}", with: vault.label)
    }
}

extension Workspace {
    func start(resolving conflict: StartupDraftConflict? = nil) async {
        guard !starting, !busy, store == nil || startupFailure != nil else { return }
        starting = true
        defer { starting = false }
        let previous = startup
        startup = nil
        startupFailure = nil
        loading = true
        guard let source = Bundle.main.url(forResource: "starter-vault", withExtension: nil) else {
            startupFailure = .catalog
            loading = false
            return
        }
        let legacyLabel = UserDefaults.standard.string(forKey: "tolaria.workspace.label")
        let fresh = await Task.detached { [home] in
            WelcomeTourPolicy.isNewWorkspace(home: home, legacyLabel: legacyLabel)
        }.value
        await state.restore()
        let store = VaultStore(home: home, starter: source, legacyLabel: legacyLabel)
        self.store = store
        do {
            try await recoverActiveCheckout()
            if let conflict {
                try await ReaderWork.run { [home] in try conflict.keepBoth(home: home) }
            }
            try await prepareStartup(store.start(), previous: previous)
        } catch WorkspaceFileError.externalChange {
            await recoverStartup(checkDraft: true)
        } catch {
            await recoverStartup(checkDraft: false)
        }
        loading = false
        finishStartup(fresh: fresh)
    }

    private func finishStartup(fresh: Bool) {
        guard startupFailure == nil else { return }
        if let active, incoming == nil, presented == nil, !busy,
           WelcomeTourPolicy.shouldPresentOnLaunch(freshInstall: fresh && active.id == "getting-started") {
            welcomeStep = .welcome
        }
        processIncomingLink()
    }

    func finishWelcomeTour() {
        welcomeStep = nil
        WelcomeTourPolicy.markCompleted()
    }

    private func recoverStartup(checkDraft: Bool) async {
        guard let saved = try? await startupLibrary(), let vault = saved.active else {
            store = nil
            startup = nil
            startupFailure = .catalog
            return
        }
        reset(to: VaultLibrary(vaults: saved.vaults, active: nil))
        let conflict = checkDraft ? try? await ReaderWork.run { [home] in
            try StartupDraftConflict.read(vault: vault, home: home)
        } : nil
        startupFailure = .selection(vault, conflict: conflict)
        if startup?.preview.matches(vault) == true {
            startup?.preview.request = nil
        } else {
            startup = nil
        }
    }

    func finishRecovery(in catalog: VaultLibrary) {
        startupFailure = nil
        startup = nil
        guard let link = incoming else { return }
        let destination = try? VaultLinks(catalog.vaults).resolve(link.vault)
        if destination == nil || destination != catalog.active { incoming = nil }
    }

    func reconcileRemoval(of vault: Vault, in revised: VaultLibrary) {
        if vault.id == active?.id || vault.id == startupFailure?.vault?.id {
            reset(to: VaultLibrary(vaults: revised.vaults, active: nil))
            if let selected = revised.active { startupFailure = .selection(selected) }
        } else {
            // A re-read can contain an external selection we have never indexed.
            catalog = VaultLibrary(vaults: revised.vaults, active: active)
        }
    }
}

struct StartupRecovery: View {
    @Environment(Workspace.self) private var model
    let failure: StartupFailure
    var preview = false
    var compact = false

    private var message: String {
        if failure.conflict != nil { return tr("editor.banner.conflict") }
        if preview { return tr("mobile.native.previewFailure") }
        return tr(failure.vault == nil ? "mobile.vaults.catalogFailed" : "mobile.native.selectionHelp")
    }

    private var symbol: String {
        failure.conflict == nil ? "folder.badge.questionmark" : "doc.on.doc"
    }

    @ViewBuilder private var description: some View {
        if let conflict = failure.conflict {
            Text(verbatim: conflict.path).font(.headline).foregroundStyle(.primary)
        }
        Text(message)
    }

    private var tint: Color {
        failure.conflict == nil ? .orange : .accentColor
    }

    var body: some View {
        if compact {
            VStack(alignment: .leading, spacing: 8) {
                Label(failure.title, phosphor: symbol)
                    .font(.headline)
                    .accessibilityAddTraits(.isHeader)
                description.font(.subheadline).foregroundStyle(.secondary)
                actions
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
            .background(.bar)
        } else {
            TolariaEmptyState(failure.title, phosphor: symbol, tint: tint, description: Text(message)) {
                if let conflict = failure.conflict {
                    Text(verbatim: conflict.path).font(.subheadline.weight(.semibold)).foregroundStyle(.primary)
                }
                actions
            }
        }
    }

    private var actions: some View {
        VStack(spacing: 12) {
            if let conflict = failure.conflict {
                Button {
                    model.state.telemetry.capture(.startupKeepBoth)
                    Task { await model.start(resolving: conflict) }
                } label: {
                    Text(tr("mobile.sync.keepBoth")).frame(minHeight: 32)
                }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("vault-recovery-keep-both")
            }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) { buttons }.fixedSize()
                VStack(spacing: 8) { buttons }
            }
        }
        .disabled(model.busy)
    }

    @ViewBuilder private var buttons: some View {
        if failure.conflict == nil {
            retry.buttonStyle(.borderedProminent)
        } else {
            retry.buttonStyle(.bordered)
        }
        if failure.vault != nil {
            Button { model.presented = .vaults } label: {
                Text(tr("workspace.manager.title")).frame(minHeight: 32)
            }
            .buttonStyle(.bordered)
        }
    }

    private var retry: some View {
        Button {
            model.state.telemetry.capture(.vaultRetry)
            Task { await model.start() }
        } label: {
            HStack(spacing: 6) {
                Image(phosphor: "arrow-clockwise").accessibilityHidden(true)
                Text(tr("pulse.retry"))
            }
            .frame(minHeight: 32)
        }
        .accessibilityIdentifier("vault-recovery-retry")
    }
}
