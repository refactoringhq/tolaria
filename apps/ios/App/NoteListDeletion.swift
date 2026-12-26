import SwiftUI

/// The dialog owns its original targets and copy, even if the list refreshes.
struct NoteListDeletion {
    let request: ListAdmission
    let title: String
    let message: String

    @MainActor
    init?(_ note: Note, in model: Workspace) {
        guard let vault = model.active?.id else { return nil }
        request = ListAdmission(vault: vault, notes: [note])
        title = tr("command.note.deleteNote")
        message = note.title
    }

    @MainActor
    init?(_ marked: MarkedNotes, order: [String], in model: Workspace, stale: () -> Void) {
        guard let vault = model.active?.id, let request = marked.admission(for: order, vault: vault) else { return nil }
        guard request.current(in: vault, library: model.library) else {
            stale()
            model.failed = "mobile.sync.stale"
            return nil
        }
        self.request = request
        title = tr("noteList.bulk.delete")
        message = tr("noteList.bulk.selectedCount")
            .replacingOccurrences(of: "{count}", with: request.notes.count.formatted())
    }
}

struct NoteDeletionDialog: ViewModifier {
    @Environment(Workspace.self) private var model
    @Binding var deletion: NoteListDeletion?
    let finish: @MainActor () -> Void

    private var presented: Binding<Bool> {
        Binding(get: { deletion != nil }, set: { if !$0 { deletion = nil } })
    }

    func body(content: Content) -> some View {
        content.confirmationDialog(deletion?.title ?? "", isPresented: presented, presenting: deletion) { choice in
            Button(choice.title, role: .destructive) { model.remove(choice.request, completion: finish) }
        } message: { choice in Text(choice.message) }
    }
}
