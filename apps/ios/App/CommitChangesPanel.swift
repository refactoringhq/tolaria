import SwiftUI
import TolariaGit

struct CommitChangesButton: View {
    @Environment(Workspace.self) private var model
    @State private var presented = false
    let vault: Vault

    var body: some View {
        Button(tr("mobile.git.commitChanges"), phosphor: "git-commit") { presented = true }
            .accessibilityIdentifier("git.changes")
            .sheet(isPresented: $presented) {
                NavigationStack {
                    CommitChangesPanel(vault: vault)
                        .navigationTitle(tr("mobile.git.commitChanges"))
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button(tr("common.cancel")) { presented = false }
                            }
                        }
                }
                .commitPanelSize()
                .presentationDragIndicator(.visible)
                .presentationContentInteraction(.scrolls)
                .defersVaultChange(while: true)
            }
            .onChange(of: model.active) { _, active in
                if active != vault { presented = false }
            }
    }
}

private extension View {
    @ViewBuilder func commitPanelSize() -> some View {
        if #available(iOS 18, *) {
            presentationSizing(.page).presentationDetents([.fraction(0.69), .large])
        } else {
            presentationDetents([.fraction(0.69), .large])
        }
    }
}

private struct CommitChangesPanel: View {
    @Environment(Workspace.self) private var model
    @State private var review: GitCommitReview?
    @State private var retry = 0
    @State private var problem: String?
    let vault: Vault

    var body: some View {
        Group {
            if let review, !review.files.isEmpty {
                CommitChoices(vault: vault, review: review)
            } else if let problem {
                VStack(spacing: 16) {
                    PhosphorMark("git-commit", size: 38).foregroundStyle(.secondary)
                    Text(tr(problem)).multilineTextAlignment(.center)
                    Button(tr("pulse.retry")) { retry += 1 }.buttonStyle(.bordered)
                }
                .padding()
            } else {
                ProgressView()
            }
        }
        .task(id: retry) { await load() }
    }

    private func load() async {
        guard review == nil, model.active == vault else { return }
        problem = nil
        do {
            let result = try await model.git.commitReview(at: vault.root)
            guard !Task.isCancelled, model.active == vault else { return }
            if result.files.isEmpty { problem = "mobile.git.noLocalChanges" } else { review = result }
        } catch GitFailure.noChanges {
            problem = "mobile.git.noLocalChanges"
        } catch GitFailure.dirty {
            problem = "mobile.git.indexBusy"
        } catch {
            if !Task.isCancelled { problem = "mobile.sync.stale" }
        }
    }
}

private struct CommitChoices: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var selected: Set<Data>
    let vault: Vault
    let review: GitCommitReview

    init(vault: Vault, review: GitCommitReview) {
        self.vault = vault
        self.review = review
        _selected = State(initialValue: Set(review.files.map(\.id)))
    }

    private var complete: Bool { selected.count == review.files.count }
    private var ready: Bool {
        !selected.isEmpty && model.active == vault && model.manualGit && model.state.gitModeReady &&
            model.canApplySelection && model.gitReview == nil
    }
    private var count: String {
        tr("mobile.git.checkedFiles")
            .replacingOccurrences(of: "{count}", with: selected.count.formatted())
            .replacingOccurrences(of: "{total}", with: review.files.count.formatted())
    }

    private var suggestion: String {
        tr("mobile.git.changeSummary").replacingOccurrences(of: "{count}", with: selected.count.formatted())
    }

    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        GeometryReader { proxy in
            let wide = proxy.size.width >= 660 && size <= .xLarge
            let layout = wide ? AnyLayout(HStackLayout(alignment: .top, spacing: 28))
                : AnyLayout(VStackLayout(alignment: .leading, spacing: 16))
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    label
                    layout {
                        candidates.frame(maxWidth: .infinity)
                        message.frame(maxWidth: .infinity)
                    }
                }
                .frame(maxWidth: wide ? 696 : 500)
                .padding(.horizontal, wide ? 26 : 20)
                .padding(.vertical, 16)
                .frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.interactively)
        }
    }

    private var message: some View {
        @Bindable var workspace = model
        return VStack(alignment: .leading, spacing: 10) {
            Text(tr("mobile.git.commitMessage")).font(.subheadline.weight(.medium))
            TextField(suggestion, text: $workspace.commitDraft, axis: .vertical)
                .lineLimit(1...5)
                .accessibilityLabel(tr("mobile.git.commitMessage"))
                .accessibilityIdentifier("git.message")
                .padding(13)
                .background(Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 13))
            buttons.padding(.top, 8)
        }
    }

    private var label: some View {
        HStack(spacing: 8) {
            PhosphorMark("git-branch", size: 17)
            Text(verbatim: vault.label).fontWeight(.semibold)
            Text(verbatim: review.branch).foregroundStyle(.secondary)
        }
        .font(.subheadline)
        .accessibilityElement(children: .combine)
    }

    private var candidates: some View {
        VStack(spacing: 0) {
            HStack {
                Text(verbatim: count).foregroundStyle(.secondary)
                Spacer()
                Button(tr(complete ? "noteList.bulk.clear" : "mobile.native.selectAll")) {
                    selected = complete ? [] : Set(review.files.map(\.id))
                }
                .accessibilityIdentifier("git.commit.toggleAll")
            }
            .font(.subheadline.weight(.medium))
            .frame(minHeight: 44)
            .padding(.bottom, 3)
            LazyVStack(spacing: 0) {
                ForEach(review.files) { file in
                    if file.id != review.files.first?.id { Divider().padding(.leading, 50) }
                    CommitCandidate(vault: vault, review: review, file: file, selected: selected.contains(file.id)) {
                        if !selected.insert(file.id).inserted { selected.remove(file.id) }
                    }
                }
            }
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color(uiColor: .separator), lineWidth: 0.5))
        }
    }

    private var buttons: some View {
        VStack(spacing: 10) {
            Button { publish(sync: true) } label: {
                Text(tr("mobile.git.commitAndSync")).frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .disabled(!complete)
            .accessibilityIdentifier("git.commit.sync")
            Button { publish(sync: false) } label: {
                Text(tr("mobile.git.commitLocal")).frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .accessibilityIdentifier("git.commit.local")
            Text(tr(complete ? "mobile.git.onlySelected" : "mobile.git.partialLocal"))
                .foregroundStyle(.secondary)
                .font(.footnote)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .disabled(!ready)
        .buttonBorderShape(.roundedRectangle(radius: 13))
        .controlSize(.large)
    }

    private func publish(sync: Bool) {
        guard ready, !sync || complete else { return }
        let paths = review.files.filter { selected.contains($0.id) }.map(\.path)
        guard Set(paths).count == selected.count,
              let choice = try? review.selection(paths: Set(paths)) else {
            model.failed = "mobile.sync.stale"
            return dismiss()
        }
        let draft = model.commitDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        let request = ReviewedCommit(message: draft.isEmpty ? suggestion : draft, selection: choice)
        dismiss()
        model.runGit(commit: request, sync: sync)
    }
}
