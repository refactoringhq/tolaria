import SwiftUI
import TolariaGit

private enum ReviewedCopy {
    case local(LocalCopyApproval)
    case git(CopyImpact)

    var action: String {
        switch self {
        case .local: "mobile.native.deleteLocalCopy"
        case .git: "mobile.native.removeLocal"
        }
    }

    var consequence: String {
        switch self {
        case .local(let approval): approval.linked ? "mobile.native.linkedRemoval" : "mobile.native.localRemoval"
        case .git: "mobile.native.keepsRemote"
        }
    }
}

struct CheckoutRemoval: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var review: ReviewedCopy?
    @State private var loading = true
    @State private var confirming = false
    let vault: Vault

    private var targetName: String {
        let all = model.catalog.vaults
        guard all.contains(where: {
            $0.id != vault.id && $0.label.localizedCaseInsensitiveCompare(vault.label) == .orderedSame
        }) else { return vault.label }
        return vault.label + " · " + VaultLinks(all).slug(for: vault)
    }

    var body: some View {
        List {
            Section {
                Button(tr("mobile.native.removeListing")) {
                    model.forget(vault)
                    dismiss()
                }
                .disabled(model.busy)
            } header: {
                Text(targetName).textCase(nil)
            } footer: {
                Text(tr("status.vault.removeConfirmMessage").replacingOccurrences(of: "{label}", with: targetName))
            }
            if loading {
                ProgressView()
            } else if let review {
                destructiveSection(review)
            } else {
                warning("mobile.native.unverifiedCopy")
            }
        }
        .navigationTitle(tr("status.vault.removeConfirmTitle"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button(tr("common.cancel")) { dismiss() } }
        }
        .task(id: vault) {
            if vault.repositoryURL != nil {
                let home = model.home
                let git = model.git
                review = try? await Task.detached(priority: .userInitiated) { [vault] in
                    try LocalBookmark(home: home, vault: vault).requireIndependent(vault.root)
                    return try await ReviewedCopy.git(git.removalImpact(at: vault.root))
                }.value
            } else {
                let storage = ManagedVaults(home: model.home)
                review = try? await .local(storage.reviewLocalCopy(vault))
            }
            loading = false
        }
    }

    private func destructiveSection(_ copy: ReviewedCopy) -> some View {
        Section {
            if case let .git(impact) = copy {
                if impact.modified { warning("mobile.native.dirtyChanges") }
                if impact.unpublished { warning("mobile.native.notUploaded") }
                if impact.privateFiles { warning("mobile.native.privateChanges") }
            }
            Button(tr(copy.action), role: .destructive) { confirming = true }
                .accessibilityIdentifier("vault.removeCopy")
                .disabled(model.busy)
                .confirmationDialog(targetName, isPresented: $confirming, titleVisibility: .visible) {
                    Button(tr(copy.action), role: .destructive) {
                        model.removeCopy(vault, reviewed: copy)
                        dismiss()
                    }
                    .accessibilityIdentifier("vault.confirmRemoval")
                    Button(tr("common.cancel"), role: .cancel) {}
                } message: { Text(tr(copy.consequence)) }
        } footer: {
            Text(tr(copy.consequence))
        }
    }

    private func warning(_ key: String) -> some View {
        Label(tr(key), systemImage: "exclamationmark.triangle")
    }
}

private extension Workspace {
    func removeCopy(_ vault: Vault, reviewed copy: ReviewedCopy) {
        perform("mobile.native.reviewCopy") { [self] in
            // A detached write may already have passed its last cancellation check.
            pendingCache?.cancel()
            await pendingCache?.value
            pendingCache = nil
            try Task.checkCancellation()
            try await state.persistHistory()
            let revised = try await removeReviewed(vault, copy)
            if vault.id == active?.id {
                reset(to: revised)
            } else {
                catalog = revised
                updateStartupList()
            }
            state.telemetry.capture(.catalog(.forget, kind: vault.repositoryURL == nil ? .local : .git))
            do {
                try await state.history.remove(vault.id)
            } catch {
                // The vault is already gone. Startup retries the history receipt.
                failed = "mobile.sync.historyFailed"
            }
        }
    }

    func removeReviewed(_ vault: Vault, _ copy: ReviewedCopy) async throws -> VaultLibrary {
        let storage = ManagedVaults(home: home)
        switch copy {
        case .local(let approval):
            guard approval.vault == vault else { throw WorkspaceFileError.externalChange }
            return try await storage.removeLocalCopy(approval)
        case .git(let expected):
            guard try await git.removalImpact(at: vault.root) == expected else {
                throw WorkspaceFileError.externalChange
            }
            return try await storage.removeCopy(vault)
        }
    }
}
