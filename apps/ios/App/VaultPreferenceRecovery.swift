import SwiftUI

extension Workspace {
    // A successful read binds an origin even when the vault has no settings file yet.
    var vaultPreferencesUnavailable: Bool { active != nil && listPreferences.origin == nil }

    func retryVaultPreferences(in vault: Vault) async throws {
        guard active == vault, vaultPreferencesUnavailable else { return }
        let store = VaultListStore(home: home, root: vault.root)
        let restored = try await ReaderWork.run { try store.read() }
        guard active == vault, vaultPreferencesUnavailable else { return }
        listPreferences = restored
    }

    func retryVaultPreferencesFromAlert(in vault: Vault) {
        Task {
            do {
                try await retryVaultPreferences(in: vault)
                if active == vault, failed == nil { dismissFailure(nil) }
            } catch {
                guard active == vault, vaultPreferencesUnavailable, failed == nil else { return }
                failed = "mobile.settings.loadFailed"
            }
        }
    }
}

struct VaultPreferenceRecovery: View {
    @Environment(Workspace.self) private var model
    @State private var retrying = false
    @State private var failed = false
    let vault: Vault
    var forWidth = false

    var body: some View {
        if !forWidth {
            Text(tr("mobile.settings.loadFailed")).foregroundStyle(.secondary)
        }
        Button {
            retrying = true
        } label: {
            HStack {
                if forWidth {
                    SettingsLabel(tr("settings.noteWidth.default"), "arrows-horizontal", .purple)
                        .foregroundStyle(.primary)
                    Spacer()
                }
                if retrying {
                    ProgressView()
                } else {
                    Text(tr("pulse.retry"))
                }
            }
        }
        .accessibilityIdentifier("vaultPreferences.retry")
        .disabled(retrying || model.busy || model.syncing)
        .task(id: retrying) {
            guard retrying else { return }
            defer { retrying = false }
            do {
                try await model.retryVaultPreferences(in: vault)
            } catch {
                failed = !Task.isCancelled && model.active == vault
            }
        }
        .alert(tr("status.sync.error"), isPresented: $failed) {
            Button(tr("common.done"), role: .cancel) {}
        } message: { Text(tr("mobile.settings.loadFailed")) }
    }
}
