import SwiftUI
import TolariaGit

struct CheckoutRemoval: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var impact: CopyImpact?
    @State private var loading = true
    @State private var confirming = false
    let vault: Vault

    var body: some View {
        List {
            Section {
                if loading {
                    ProgressView()
                } else {
                    impactSummary
                }
            } header: {
                Text(vault.label)
            } footer: {
                Text(tr("mobile.native.keepsRemote"))
            }
            Section {
                Button(tr("mobile.native.removeListing")) {
                    model.forget(vault)
                    dismiss()
                }
                .disabled(model.busy)
            } footer: {
                Text(tr("status.vault.removeConfirmMessage").replacingOccurrences(of: "{label}", with: vault.label))
            }
            Section {
                Button(tr("mobile.native.removeLocal"), role: .destructive) { confirming = true }
                    .disabled(model.busy || loading)
                    .confirmationDialog(vault.label, isPresented: $confirming, titleVisibility: .visible) {
                        Button(tr("mobile.native.removeLocal"), role: .destructive) {
                            model.removeCopy(vault, expected: impact)
                            dismiss()
                        }
                    } message: { Text(tr("mobile.native.keepsRemote")) }
            }
        }
        .navigationTitle(tr("status.vault.removeConfirmTitle"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button(tr("common.cancel")) { dismiss() } }
        }
        .task {
            impact = try? await model.git.removalImpact(at: vault.root)
            loading = false
        }
    }

    @ViewBuilder private var impactSummary: some View {
        if let impact {
            if impact.modified { warning("mobile.native.dirtyChanges") }
            if impact.unpublished { warning("mobile.native.notUploaded") }
            if impact.privateFiles { warning("mobile.native.privateChanges") }
            if !impact.modified && !impact.unpublished && !impact.privateFiles {
                Label(vault.label, systemImage: "externaldrive")
            }
        } else {
            warning("mobile.native.unknownChanges")
        }
    }

    private func warning(_ key: String) -> some View {
        Label(tr(key), systemImage: "exclamationmark.triangle")
    }
}

extension Workspace {
    func removeCopy(_ vault: Vault, expected: CopyImpact?) {
        perform("mobile.vaults.catalogFailed") { [self] in
            // A detached write may already have passed its last cancellation check.
            pendingCache?.cancel()
            await pendingCache?.value
            pendingCache = nil
            let current = try? await git.removalImpact(at: vault.root)
            guard current == expected else { throw WorkspaceFileError.externalChange }
            try Task.checkCancellation()
            try await state.persistHistory()
            let revised = try await ManagedVaults(home: home).removeCopy(vault)
            if vault.id == active?.id {
                reset(to: revised)
            } else {
                catalog = revised
                updateStartupList()
            }
            try await state.history.remove(vault.id)
        }
    }
}
