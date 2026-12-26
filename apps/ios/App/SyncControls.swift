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
    @State private var choices: [String: GitChoice] = [:]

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
            reviewSection(review)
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
                        Button(tr("mobile.git.commitLocal"), systemImage: "internaldrive") {
                            model.commit(model.commitDraft, push: false)
                        }
                        Button(tr("mobile.git.commitAndSync"), systemImage: "arrow.up.circle") {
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
                Button(tr("status.sync.now"), systemImage: "arrow.triangle.2.circlepath") { model.synchronize() }
                    .disabled(needsDecision)
                    .accessibilityIdentifier("git.sync")
                if let id = model.syncRecord.lastCommitId {
                    Text(tr("mobile.sync.lastCommit").replacingOccurrences(of: "{commit}", with: id))
                        .monospacedDigit().foregroundStyle(.secondary).font(.footnote)
                }
            }
        }
        if !model.syncRecord.localOnlyPaths.isEmpty {
            Section(tr("mobile.vaults.localOnly")) {
                ForEach(model.syncRecord.localOnlyPaths.sorted(), id: \.self) { path in
                    Label(path, systemImage: "icloud.slash").font(.subheadline)
                }
            }
            .accessibilityIdentifier("git.localOnly")
        }
        NavigationLink(tr("mobile.vaults.github")) { GitHubPanel() }
            .disabled(model.busy)
    }

    @ViewBuilder private func reviewSection(_ review: GitReview) -> some View {
        ForEach(model.versions) { version in
            Section(version.path) {
                preview(version.local, key: "mobile.sync.localVersion")
                preview(version.remote, key: "mobile.sync.remoteVersion")
                Picker(tr("mobile.sync.review"), selection: Binding(
                    get: { choices[version.path] }, set: { choices[version.path] = $0 }
                )) {
                    Text(tr("mobile.sync.review")).tag(nil as GitChoice?)
                    Text(tr("mobile.sync.localVersion")).tag(GitChoice.local as GitChoice?)
                    Text(tr("mobile.sync.remoteVersion")).tag(GitChoice.remote as GitChoice?)
                    Text(tr("mobile.sync.keepBoth")).tag(GitChoice.both as GitChoice?)
                }
            }
        }
        Button(tr("mobile.sync.continue")) {
            model.runGit(resolution: GitResolution(review: review, choices: choices))
        }
        .disabled(needsDecision || review.paths.contains { choices[$0] == nil })
        .onChange(of: model.gitReview) { choices.removeAll() }
    }

    private func preview(_ value: GitPreview, key: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(tr(key)).font(.headline)
            switch value {
            case .deleted: Text(tr("mobile.sync.deleted"))
            case .binary: Text(tr("mobile.sync.binary"))
            case .text(let body, let truncated):
                ScrollView {
                    Text(body).textSelection(.enabled).font(.system(.footnote, design: .monospaced))
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .frame(maxHeight: 240)
                if truncated { Text(tr("mobile.sync.previewTruncated")).font(.caption) }
            }
        }
    }
}

struct PendingIndicator: View {
    @Environment(Workspace.self) private var model
    let path: String

    var body: some View {
        if model.gitVault, model.syncRecord.localOnlyPaths.contains(path) {
            Image(systemName: "icloud.slash")
                .font(.caption)
                .foregroundStyle(.orange)
                .accessibilityLabel(tr("mobile.vaults.localOnly"))
        } else if model.remoteVault, model.syncRecord.pending(path) {
            Image(systemName: "icloud.and.arrow.up")
                .font(.caption)
                .foregroundStyle(.secondary)
                .accessibilityLabel(tr("mobile.sync.pendingShort"))
        }
    }
}
