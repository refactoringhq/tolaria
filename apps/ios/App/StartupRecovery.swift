import SwiftUI

enum StartupFailure {
    case catalog
    case selection(Vault)

    var vault: Vault? {
        if case .selection(let vault) = self { return vault }
        return nil
    }

    var title: String {
        guard let vault else { return tr("mobile.native.catalogTitle") }
        return tr("mobile.native.selectionTitle").replacingOccurrences(of: "{label}", with: vault.label)
    }
}

extension Workspace {
    func start() async {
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
        await state.restore()
        let legacyLabel = UserDefaults.standard.string(forKey: "tolaria.workspace.label")
        let store = VaultStore(home: home, starter: source, legacyLabel: legacyLabel)
        self.store = store
        do {
            try await recoverActiveCheckout()
            try await prepareStartup(store.start(), previous: previous)
        } catch {
            await recoverStartup()
        }
        loading = false
        if startupFailure == nil { processIncomingLink() }
    }

    private func recoverStartup() async {
        guard let saved = try? await startupLibrary(), let vault = saved.active else {
            store = nil
            startup = nil
            startupFailure = .catalog
            return
        }
        reset(to: VaultLibrary(vaults: saved.vaults, active: nil))
        startupFailure = .selection(vault)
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
        if preview { return tr("mobile.native.previewFailure") }
        return tr(failure.vault == nil ? "mobile.vaults.catalogFailed" : "mobile.native.selectionHelp")
    }

    var body: some View {
        if compact {
            VStack(alignment: .leading, spacing: 8) {
                Label(failure.title, systemImage: "folder.badge.questionmark")
                    .font(.headline)
                    .accessibilityAddTraits(.isHeader)
                Text(message).font(.subheadline).foregroundStyle(.secondary)
                actions
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
            .background(.bar)
        } else {
            ContentUnavailableView {
                Label(failure.title, systemImage: "folder.badge.questionmark")
            } description: {
                Text(message)
            } actions: {
                actions
            }
        }
    }

    private var actions: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 12) { buttons }.fixedSize()
            VStack(spacing: 8) { buttons }
        }
        .disabled(model.busy)
    }

    @ViewBuilder private var buttons: some View {
        Button {
            model.state.telemetry.capture(.vaultRetry)
            Task { await model.start() }
        } label: {
            HStack(spacing: 6) {
                Image(systemName: "arrow.clockwise").accessibilityHidden(true)
                Text(tr("pulse.retry"))
            }
            .frame(minHeight: 32)
        }
        .buttonStyle(.borderedProminent)
        .accessibilityIdentifier("vault-recovery-retry")
        if failure.vault != nil {
            Button { model.presented = .vaults } label: {
                Text(tr("workspace.manager.title")).frame(minHeight: 32)
            }
            .buttonStyle(.bordered)
        }
    }
}
