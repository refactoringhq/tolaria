import SwiftUI

struct DraftRecovery {
    let editor: EditorSession
    var keepBoth = false
}

extension Workspace {
    func showsDraftRecovery(for draft: EditorSession) -> Bool {
        guard draft === editor, draft.failed, presented == nil, workspaceSheets.isEmpty,
              !syncInteraction.defersTransfer else { return false }
        // Properties is a side column at regular iPad widths, a sheet elsewhere.
        return splitEditor || (pages.last == .editor && !draft.inspector)
    }

    func reportSaveFailure() {
        if let editor, showsDraftRecovery(for: editor) { return }
        failed = "mobile.vaults.saveFailed"
    }
}

struct DraftFailureBar: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    let editor: EditorSession
    @State private var retrying = false

    private var message: String {
        tr(editor.hasConflict ? "editor.banner.conflict" : "mobile.vaults.saveFailed")
    }

    private var layout: AnyLayout {
        if editor.hasConflict || textSize.isAccessibilitySize {
            return AnyLayout(VStackLayout(spacing: 4))
        }
        return AnyLayout(HStackLayout(spacing: 12))
    }

    var body: some View {
        layout {
            HStack(alignment: .top, spacing: 8) {
                Image(phosphor: "warning").foregroundStyle(.red).accessibilityHidden(true)
                Text(message).font(.subheadline).fixedSize(horizontal: false, vertical: true)
            }
            HStack(spacing: 12) {
                exportMenu
                retryButton
                if editor.hasConflict {
                    Button(tr("mobile.sync.keepBoth"), action: keepBoth)
                        .accessibilityIdentifier("note.keepBoth")
                        .buttonStyle(.borderedProminent)
                }
            }
        }
        .disabled(model.busy || retrying)
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity)
        .background(.bar)
        .onAppear { announceFailure() }
    }

    private var exportMenu: some View {
        Menu {
            Button(tr("mobile.native.exportDraft"), phosphor: "file-arrow-down") {
                guard let draft = model.snapshotForExport(editor, format: .markdown) else { return }
                editor.export = draft
                model.state.telemetry.capture(.draftExported)
            }
            Button(tr("mobile.native.copyMarkdown"), phosphor: "clipboard-text") {
                model.copyMarkdown(editor)
            }
        } label: {
            PhosphorMark("export", size: 20)
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(tr("mobile.native.exportCopy"))
        .accessibilityIdentifier("note.recoverCopy")
    }

    private var retryButton: some View {
        Button(action: retry) {
            Text(tr("pulse.retry"))
                .font(.body.weight(.semibold))
                .fixedSize()
                .frame(minWidth: 44, minHeight: 44)
                .opacity(retrying ? 0 : 1)
                .overlay { if retrying { ProgressView().accessibilityHidden(true) } }
                .contentShape(Rectangle())
        }
        .accessibilityLabel(tr("pulse.retry"))
        .accessibilityValue(retrying ? tr("mobile.vaults.saving") : "")
    }

    private func retry() {
        guard !model.busy, !retrying else { return }
        model.perform(recovering: DraftRecovery(editor: editor)) {}
        guard let operation = model.operation else { return }
        retrying = true
        Task {
            await operation.value
            retrying = false
            announceFailure()
        }
    }

    private func announceFailure() {
        guard model.showsDraftRecovery(for: editor) else { return }
        UIAccessibility.post(notification: .announcement, argument: message)
    }

    private func keepBoth() {
        model.perform(recovering: DraftRecovery(editor: editor, keepBoth: true)) {
            try await model.reload()
            model.history.visit(Location(scope: model.scope, path: editor.note.path, archived: model.showArchived))
        }
    }
}
