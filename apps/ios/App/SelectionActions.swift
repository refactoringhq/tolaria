import SwiftUI

struct SelectionSummary: View {
    @Environment(Workspace.self) private var model
    @Binding var marked: MarkedNotes
    let notes: [Note]
    let count: Int

    private var title: String {
        tr(count == notes.count ? "noteList.bulk.clear" : "mobile.native.selectAll")
    }

    var body: some View {
        HStack(spacing: 6) {
            let text = tr("noteList.bulk.selectedCount").replacingOccurrences(of: "{count}", with: count.formatted())
            Text(text).font(.headline).lineLimit(1).minimumScaleFactor(0.75)
                .contentTransition(.numericText()).motionProbe(.bulk)
            Button {
                marked.toggleAll(in: notes, library: model.library)
            } label: {
                PhosphorMark(count == notes.count ? "check-square" : "selection-all", size: 22)
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel(title)
            .accessibilityIdentifier("selection.all")
            .disabled(notes.isEmpty || model.busy)
        }
    }
}

/// A mixed selection adds missing stars. A fully starred selection removes them.
struct SelectionFavoriteButton: View {
    @Environment(Workspace.self) private var model
    let request: ListAdmission?
    let finish: @MainActor () -> Void

    private var removing: Bool { request?.notes.allSatisfy(\.favorite) == true }

    var body: some View {
        Button(action: apply) {
            PhosphorMark("star", size: 23, filled: removing)
                .frame(maxWidth: .infinity, minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
        .disabled(request == nil || !model.canApplySelection)
        .accessibilityLabel(tr(removing ? "mobile.swipe.unfavorite" : "mobile.swipe.favorite"))
        .accessibilityIdentifier("selection.favorite")
    }

    private func apply() {
        guard model.canApplySelection, let request = request?.capturingDraft(in: model) else { return }
        let desired = !removing
        model.execute({
            guard request.current(in: model.active?.id, library: model.library) else {
                throw WorkspaceFileError.externalChange
            }
            return .favorites(.selection(request.notes, desired))
        }, completion: {
            model.state.telemetry.capture(.selectionFavorites)
            finish()
        })
    }
}

extension Workspace {
    var canApplySelection: Bool { !busy && !syncing && failed == nil && listRequests.writes.isEmpty }
}

extension ListAdmission {
    @MainActor func capturingDraft(in model: Workspace) -> Self? {
        guard let editor = model.editor else { return self }
        return replacingDraft(at: editor.note.path) { original in
            guard editor.represents(original), !editor.hasConflict else {
                model.failed = "mobile.sync.stale"
                return nil
            }
            guard editor.finishComposition() else { return nil }
            return editor.currentNote()
        }
    }
}
