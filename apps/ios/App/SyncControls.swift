import SwiftUI
import TolariaGit

struct OperationStatus: View {
    @Environment(Workspace.self) private var model

    var body: some View {
        if let progress = model.progress, progress.total > 0 {
            VStack(alignment: .leading, spacing: 6) {
                ProgressView(value: Double(progress.completed), total: Double(progress.total)) {
                    Text(tr(progress.phase == .push ? "mobile.vaults.push" : "mobile.vaults.cloneReceiving"))
                }
                Text(tr("mobile.vaults.cloneCount")
                    .replacingOccurrences(of: "{loaded}", with: progress.completed.formatted())
                    .replacingOccurrences(of: "{total}", with: progress.total.formatted()))
                    .font(.footnote.monospacedDigit()).foregroundStyle(.secondary)
            }
        } else {
            HStack {
                ProgressView()
                Text(tr(model.cloning ? "mobile.vaults.cloning" : "status.sync.syncing"))
            }
        }
    }
}

struct GitSyncControls: View {
    @Environment(Workspace.self) private var model

    let needsSignIn: Bool

    private var account: some View {
        NavigationLink(tr("mobile.vaults.github")) { GitHubPanel() }
            .disabled(model.busy)
    }

    private var needsDecision: Bool {
        model.busy || !model.state.gitModeReady
    }

    @ViewBuilder private var automaticRecovery: some View {
        if let choice = model.state.automaticFailure {
            Text(tr("mobile.settings.saveFailed")).foregroundStyle(.secondary)
            Button(tr("pulse.retry")) {
                Task { await model.state.retryAutomatic(choice) }
            }
            .disabled(model.busy || model.state.saving)
            .accessibilityIdentifier("git.automatic.retry")
        }
    }

    var body: some View {
        @Bindable var workspace = model
        if needsSignIn { account }
        if model.state.failure == .load {
            Section {
                Text(tr("mobile.settings.loadFailed")).foregroundStyle(.secondary)
                Button(tr("pulse.retry")) {
                    Task { await model.state.retry(.load) }
                }
                .disabled(model.busy)
                .accessibilityIdentifier("git.load.retry")
            }
        }
        if let request = model.uploadReview, model.active?.id == request.vault {
            UploadReviewSection(request: request).disabled(needsDecision)
        }
        if let review = model.gitReview {
            if model.state.automaticFailure != nil { Section { automaticRecovery } }
            comparison(review)
        } else {
            Section {
                Toggle(tr("settings.autogit.enable"), isOn: model.state.binding(\.autoGit))
                    .disabled(model.busy || !model.state.loaded || model.state.saving)
                    .accessibilityIdentifier("git.automatic")
                automaticRecovery
                if model.state.loaded && model.manualGit {
                    TextField(tr("mobile.git.commitMessage"), text: $workspace.commitDraft, axis: .vertical)
                        .lineLimit(1...4).accessibilityIdentifier("git.message")
                    Group {
                        Button(tr("mobile.git.commitLocal"), phosphor: "hard-drive") {
                            model.commit(model.commitDraft, push: false)
                        }
                        Button(tr("mobile.git.commitAndSync"), phosphor: "arrow-circle-up") {
                            model.commit(model.commitDraft, push: true)
                        }
                    }
                    .disabled(needsDecision || model.commitDraft
                        .trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            } footer: {
                if model.state.automaticGitEnabled { Text(tr("mobile.settings.autoGitForeground")) }
            }
            Section {
                Button(tr("status.sync.now"), phosphor: "arrows-clockwise") { model.synchronize() }
                    .disabled(needsDecision)
                    .accessibilityIdentifier("git.sync")
                if let id = model.syncRecord.lastCommitId {
                    Text(tr("mobile.sync.lastCommit").replacingOccurrences(of: "{commit}", with: id))
                        .monospacedDigit().foregroundStyle(.secondary).font(.footnote)
                }
            }
        }
        if let vault = model.active, vault.repositoryURL != nil {
            Section {
                NavigationLink {
                    GitPulsePanel(vault: vault).id(vault.id)
                } label: {
                    Label(tr("mobile.git.pulse"), phosphor: "pulse")
                }
                .disabled(model.busy)
                .accessibilityIdentifier("git.pulse")
            }
        }
        if !model.syncRecord.localOnlyPaths.isEmpty {
            Section(tr("mobile.vaults.localOnly")) {
                ForEach(model.syncRecord.localOnlyPaths.sorted(), id: \.self) { path in
                    Label(path, phosphor: "cloud-slash").font(.subheadline)
                }
            }
            .accessibilityIdentifier("git.localOnly")
        }
        if !needsSignIn { account }
    }

    private func comparison(_ review: GitReview) -> some View {
        let files = model.versions.map(ConflictComparison.File.init)
        return ConflictComparison(files: files, revision: review) { choices in
            guard review == model.gitReview, !needsDecision else { return }
            model.runGit(resolution: GitResolution(review: review, choices: choices.mapValues(\.git)))
        }
        .disabled(needsDecision || files.map(\.path) != review.paths)
    }
}

struct PendingIndicator: View {
    @Environment(Workspace.self) private var model
    let path: String

    var body: some View {
        if model.gitVault, model.syncRecord.localOnlyPaths.contains(path) {
            Image(phosphor: "cloud-slash")
                .font(.caption)
                .foregroundStyle(.orange)
                .accessibilityLabel(tr("mobile.vaults.localOnly"))
        } else if model.remoteVault, model.syncRecord.pending(path) {
            Image(phosphor: "cloud-arrow-up")
                .font(.caption)
                .foregroundStyle(.secondary)
                .accessibilityLabel(tr("mobile.sync.pendingShort"))
        }
    }
}
