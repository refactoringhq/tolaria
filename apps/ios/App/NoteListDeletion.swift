import SwiftUI

/// The dialog owns its original targets and copy, even if the list refreshes.
struct NoteListDeletion {
    enum Source: Equatable {
        case row(String)
        case selection
    }

    let source: Source
    let request: ListAdmission
    let title: String
    let message: String

    @MainActor
    init?(_ note: Note, in model: Workspace) {
        guard let vault = model.active?.id else { return nil }
        source = .row(note.path)
        request = ListAdmission(vault: vault, notes: [note])
        title = tr("mobile.native.moveToTrash")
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
        source = .selection
        self.request = request
        title = tr("mobile.native.moveToTrash")
        message = tr("noteList.bulk.selectedCount")
            .replacingOccurrences(of: "{count}", with: request.notes.count.formatted())
    }
}

struct NoteDeletionDialog: ViewModifier {
    @Environment(Workspace.self) private var model
    @Binding var deletion: NoteListDeletion?
    let source: NoteListDeletion.Source
    let finish: @MainActor () -> Void

    private var choice: NoteListDeletion? {
        deletion?.source == source ? deletion : nil
    }

    private var presented: Binding<Bool> {
        Binding(get: { choice != nil }, set: { if !$0 { dismiss() } })
    }

    // Only the presenting control may dismiss the request. Other rows can
    // leave the screen while the user is deciding.
    private func dismiss() {
        if choice != nil { deletion = nil }
    }

    func body(content: Content) -> some View {
        content.confirmationDialog(choice?.title ?? "", isPresented: presented, presenting: choice) { choice in
            Button(choice.title, role: .destructive) { model.remove(choice.request, completion: finish) }
        } message: { choice in Text(choice.message) }
        .onDisappear(perform: dismiss)
    }
}
