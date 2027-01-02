import SwiftUI
import TolariaGit

struct PulseRestoreControl: View {
    @Environment(Workspace.self) private var model
    @State private var preparing = false
    @State private var request: PulseRestoreRequest?
    @State private var confirming = false
    @State private var message: String?
    let vault: Vault
    let file: GitPulse.File
    let source: String

    var body: some View {
        if let note = model.library[file.path], note.path.utf8.elementsEqual(file.path.utf8),
           LocalVersionSnapshot.allows(note), PulseReplacement.allows(source: source, path: file.path),
           model.active == vault {
            VStack(spacing: 10) { controls(note) }
                .font(.subheadline)
                .multilineTextAlignment(.center)
                .padding()
                .frame(maxWidth: .infinity)
                .background(.bar)
                .interactiveDismissDisabled(model.busy || preparing)
                .defersVaultChange(while: preparing || confirming || model.busy)
                .task(id: preparing) { if preparing { await prepare() } }
                .alert(tr("mobile.versions.restorePrompt"), isPresented: $confirming, presenting: request) { ticket in
                    Button(tr("common.cancel"), role: .cancel) { request = nil }
                    Button(tr("noteList.changes.restore")) { restore(ticket) }
                } message: { _ in
                    Text(verbatim: tr("mobile.git.restoreDetail").replacingOccurrences(of: "{file}", with: file.path))
                }
        }
    }

    @ViewBuilder private func controls(_ note: Note) -> some View {
        if let message {
            status(message)
        } else if note.source.utf8.elementsEqual(source.utf8) {
            Text(tr("mobile.versions.same")).foregroundStyle(.secondary)
        } else if !model.manualGit {
            Text(tr("mobile.git.restoreManual")).foregroundStyle(.secondary)
        } else if preparing || model.busy {
            ProgressView().accessibilityLabel(tr("mobile.versions.restoreHere"))
        } else {
            Button(tr("mobile.versions.restoreHere"), action: { preparing = true })
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(!canRestore)
                .accessibilityIdentifier("pulse.restore")
        }
    }

    @ViewBuilder private func status(_ message: String) -> some View {
        Text(tr(message))
            .accessibilityIdentifier(message == "mobile.git.restored" ? "pulse.restored" : "pulse.error")
        if canReviewChanges {
            CommitChangesButton(vault: vault, title: "mobile.git.workingChanges")
                .disabled(model.busy || model.uploadReview != nil)
        }
    }

    private var canReviewChanges: Bool {
        model.manualGit && model.state.gitModeReady && model.gitReview == nil
    }

    private var canRestore: Bool {
        model.canApplySelection && PulseRestoreRequest.available(in: model, vault: vault) &&
            !model.syncRecord.localOnlyPaths.contains(file.path)
    }

    private func prepare() async {
        defer { preparing = false }
        do {
            request = try await PulseRestoreRequest.prepare(in: model, vault: vault, file: file, source: source)
            confirming = true
        } catch {
            if !Task.isCancelled { message = "mobile.sync.stale" }
        }
    }

    private func restore(_ ticket: PulseRestoreRequest) {
        request = nil
        guard canRestore else {
            message = "mobile.sync.stale"
            return
        }
        model.state.telemetry.capture(.git(.restoreVersion))
        model.perform {
            do {
                try await ticket.apply(in: model)
                message = "mobile.git.restored"
            } catch GitFailure.staleReview, GitFailure.dirty {
                message = "mobile.sync.stale"
            } catch {
                message = "mobile.git.restoreFailed"
            }
        }
    }
}
