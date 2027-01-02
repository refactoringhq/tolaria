import SwiftUI

struct InboxFiling {
    let step: WritingWorkflow.Step
    let order: TabletListSelection
    let collection: UUID
    let split: Bool
    let advance: Bool
}

extension Workspace {
    var writingWorkflow: WritingWorkflow? {
        active.map { WritingWorkflow(vault: $0.id) }
    }

    /// The queue keeps this with the original edit, including on retry.
    /// Filing another row or unfiling a note never navigates the editor.
    func inboxFiling(for edit: FlagEdit) -> InboxFiling? {
        guard edit.key == "_organized", edit.enabled, edit.note.inInbox,
              scope == .inbox, selected?.path == edit.note.path, let workflow = writingWorkflow else { return nil }
        let order = listRequests.listOrder
        guard let step = workflow.afterFiling(edit.note.path, tablet: splitEditor,
                                             visible: orderedInbox(order)) else { return nil }
        return InboxFiling(step: step, order: order, collection: collectionChoice,
                           split: splitEditor, advance: workflow.advanceAfterFiling)
    }

    /// The successful flag write can itself replace the editor. Only compare
    /// session identities across the subsequent asynchronous read of its neighbor.
    func followOrganization(_ edit: FlagEdit, filing: InboxFiling) async {
        guard let disk, canFollow(edit, filing), let session = editor?.id else { return }
        var next: Note?
        switch filing.step {
        case .list: break
        case .note(let path):
            guard let candidate = library[path],
                  let read = try? await ListNoteReadback(candidate).readback(on: disk),
                  editor?.id == session, canFollow(edit, filing), stillVisible(read, in: filing.order) else { return }
            next = read
        }
        if let next {
            display(EditorSession(note: next, disk: disk), reveal: false)
        } else {
            editor = nil
            withAnimation { pages = [.list] }
        }
        if splitEditor { tabletReveal = next?.path }
        history.replaceCurrent(with: Location(scope: scope, path: next?.path))
    }

    private func canFollow(_ edit: FlagEdit, _ filing: InboxFiling) -> Bool {
        guard active?.id == edit.vault, scope == .inbox, collectionChoice == filing.collection,
              selected?.path == edit.note.path, selected?.organized == true else { return false }
        guard !Task.isCancelled, !listRequests.hasPendingNavigation, editor?.needsSaveBeforeCreation == false,
              presented == nil, splitEditor || pages.last == .editor else { return false }
        return splitEditor == filing.split && listRequests.listOrder == filing.order
            && writingWorkflow?.advanceAfterFiling == filing.advance
    }

    private func orderedInbox(_ order: TabletListSelection) -> [Note] {
        let filter = CollectionFilter(order.query, preferences: listPreferences)
        let visible = filter.filter(listRows, in: library, display: displayedFields)
        guard order.sortByTitle else { return visible }
        return visible.sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
    }

    private func stillVisible(_ note: Note, in order: TabletListSelection) -> Bool {
        guard listRows.contains(where: { $0.path == note.path }) else { return false }
        let filter = CollectionFilter(order.query, preferences: listPreferences)
        return filter.matches(note, library: library, display: displayedFields(for: note))
    }
}
