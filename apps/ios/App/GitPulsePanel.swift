import SwiftUI
import TolariaGit

struct GitPulsePanel: View {
    @Environment(Workspace.self) private var model
    @State private var opened = false
    let vault: Vault

    var body: some View {
        PulseReader(vault: vault) { client in
            try await client.pulse(at: vault.root)
        } content: { history in
            List {
                Section {
                    Label(vault.label, phosphor: "git-branch")
                        .badge(Text(verbatim: history.branch))
                } footer: {
                    Text(tr("mobile.git.pulseHelp"))
                }
                if history.commits.isEmpty {
                    Section {
                        Text(tr("pulse.noActivity"))
                    } footer: {
                        Text(tr("pulse.emptyDescription"))
                    }
                } else {
                    Section {
                        ForEach(history.commits) { commit in
                            if commit.shallow {
                                CommitLabel(commit: commit)
                            } else {
                                NavigationLink {
                                    CommitFiles(vault: vault, commit: commit)
                                } label: {
                                    CommitLabel(commit: commit)
                                }
                                .accessibilityIdentifier("pulse.commit")
                            }
                        }
                    } footer: {
                        if history.commits.last?.shallow == true {
                            Text(tr("mobile.git.pulseBoundary")).accessibilityIdentifier("pulse.shallow")
                        }
                    }
                }
                if model.manualGit && model.state.gitModeReady && model.gitReview == nil {
                    Section {
                        CommitChangesButton(vault: vault, title: "mobile.git.workingChanges")
                            .disabled(model.busy || model.uploadReview != nil)
                    }
                }
            }
        }
        .navigationTitle(tr("mobile.git.pulse"))
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            guard !opened, model.active == vault else { return }
            opened = true
            model.state.telemetry.capture(.git(.pulse))
        }
    }
}

private struct CommitLabel: View {
    let commit: GitPulse.Commit

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            PhosphorMark("git-commit", size: 22).foregroundStyle(.tint).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: commit.subject.isEmpty ? String(commit.id.prefix(8)) : commit.subject)
                    .lineLimit(4)
                Text(commit.date, format: .dateTime.day().month().year().hour().minute())
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                Text(verbatim: String(commit.id.prefix(8)))
                    .font(.system(.footnote, design: .monospaced))
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 3)
        .accessibilityElement(children: .combine)
    }
}

private struct CommitFiles: View {
    let vault: Vault
    let commit: GitPulse.Commit

    var body: some View {
        PulseReader(vault: vault) { client in
            try await client.pulseChanges(at: vault.root, commit: commit)
        } content: { changes in
            List {
                Section { CommitLabel(commit: commit) }
                Section {
                    if changes.files.isEmpty { Text(tr("mobile.git.pulseEmpty")) }
                    ForEach(changes.files) { file in
                        NavigationLink {
                            CommittedFile(vault: vault, file: file)
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(verbatim: file.path).lineLimit(3).truncationMode(.middle)
                                status(file.kind).font(.footnote)
                            }
                        }
                        .accessibilityIdentifier("pulse.file")
                    }
                } header: {
                    Text(tr("menu.go.changes"))
                } footer: {
                    if changes.truncated {
                        Text(tr("mobile.git.pulseLimit")
                            .replacingOccurrences(of: "{count}", with: changes.files.count.formatted()))
                    }
                }
            }
        }
        .navigationTitle(String(commit.id.prefix(8)))
    }

    @ViewBuilder private func status(_ kind: GitPulse.File.Kind) -> some View {
        switch kind {
        case .added: Text(tr("mobile.git.pulseAdded")).foregroundStyle(.green)
        case .deleted: Text(tr("mobile.sync.deleted")).foregroundStyle(.red)
        case .modified: Text(tr("noteList.sort.modified")).foregroundStyle(.secondary)
        }
    }
}

private struct CommittedFile: View {
    let vault: Vault
    let file: GitPulse.File

    var body: some View {
        PulseReader(vault: vault) { client in
            try await client.pulsePreview(at: vault.root, file: file)
        } content: { preview in
            GitPreviewList(path: file.path, kind: file.kind, preview: preview)
                .accessibilityIdentifier("pulse.preview")
                .safeAreaInset(edge: .bottom) {
                    if case .text(let source, truncated: false) = preview.after {
                        PulseRestoreControl(vault: vault, file: file, source: source)
                    }
                }
        }
        .navigationTitle(tr("mobile.native.preview"))
    }
}

struct GitPreviewList: View {
    let path: String
    let kind: GitPulse.File.Kind
    let preview: GitPulse.Preview

    @State private var comparison: VersionComparison?
    @State private var fullText = false

    var body: some View {
        List {
            Section { Text(verbatim: path).font(.subheadline) }
            if comparison != nil {
                Picker(tr("mobile.native.preview"), selection: $fullText) {
                    Text(tr("menu.go.changes")).tag(false)
                    Text(tr("mobile.native.preview")).tag(true)
                }
                .pickerStyle(.segmented)
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
            }
            if let comparison, !fullText {
                PulseDiff(changes: comparison)
            } else {
                if kind != .added {
                    Section(tr("mobile.git.pulseBefore")) { source(preview.before) }
                }
                if kind != .deleted {
                    Section(tr("mobile.git.pulseAfter")) { source(preview.after) }
                }
            }
        }
        .textSelection(.enabled)
        .task {
            comparison = try? await ReaderWork.run { [preview] in preview.comparison() }
        }
    }

    @ViewBuilder private func source(_ value: GitPreview?) -> some View {
        switch value {
        case .text(let text, _):
            Text(verbatim: text).font(.system(.subheadline, design: .monospaced))
                .fixedSize(horizontal: false, vertical: true)
        case .binary: Text(tr("mobile.sync.binary"))
        case .deleted: Text(tr("mobile.sync.deleted"))
        case nil: Text(tr("filePreview.previewUnavailable"))
        }
    }
}

struct PulseReader<Value: Sendable, Content: View>: View {
    @Environment(Workspace.self) private var model
    @State private var value: Value?
    @State private var failed = false
    @State private var stale = false
    @State private var retry = 0

    let vault: Vault
    let read: (GitClient) async throws -> Value
    @ViewBuilder let content: (Value) -> Content

    var body: some View {
        Group {
            if model.active != vault || stale {
                Text(tr("pulse.loadError"))
            } else if let value {
                content(value)
            } else if failed {
                VStack(spacing: 12) {
                    Text(tr("pulse.loadError"))
                    Button(tr("pulse.retry")) { retry += 1 }
                }
            } else {
                ProgressView(tr("pulse.loadingActivity"))
            }
        }
        .task(id: retry) {
            guard model.active == vault, value == nil, !stale else { return }
            failed = false
            do {
                let result = try await read(model.git)
                guard !Task.isCancelled, model.active == vault else { return }
                value = result
            } catch GitFailure.staleReview {
                if !Task.isCancelled { stale = true }
            } catch {
                if !Task.isCancelled { failed = true }
            }
        }
    }
}
