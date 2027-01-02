import SwiftUI

/// Show the indexed excerpt or the visible draft without navigating away from the editor.
struct NoteActionPreview: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var next: (() -> Void)?
    @State private var export: NoteExport?
    @State private var readingCopy = false
    @State private var shareFailed = false
    let note: Note
    let tablet: Bool
    let canMoveFavorite: Bool
    let open: () -> Void
    let select: (() -> Void)?
    let delete: () -> Void

    private var editor: EditorSession? {
        // A compact pane switch keeps the session alive for Undo. Its saved file
        // can still change while hidden, so only a visible draft may bypass readback.
        guard let current = model.visibleEditor(compact: !tablet), current.note.path == note.path else { return nil }
        return current
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                card
                actions
            }
            .padding(tablet ? 8 : 16)
        }
        .scrollBounceBehavior(.basedOnSize)
        .frame(width: tablet ? 328 : nil, height: tablet ? 548 : nil)
        .presentationBackground(Color(uiColor: .systemGroupedBackground))
        .sheet(item: $export) { NoteExportPreview(export: $0).workspaceSheet() }
        .task(id: readingCopy) {
            if readingCopy { await prepareCopy() }
        }
        .alert(tr("mobile.editor.readFailed"), isPresented: $shareFailed) {
            Button(tr("common.cancel"), role: .cancel) {}
        } message: { Text(tr("mobile.native.historyConflict")) }
        .onDisappear(perform: runAction)
        .workspaceSheet()
    }

    private var card: some View {
        // A raw buffer includes YAML. Use the same body-only excerpt as the list.
        let text = NoteRowPreview(note: note, draft: editor?.raw == false ? editor?.text : nil)
        let folder = (note.path as NSString).deletingLastPathComponent
        let detail = folder.isEmpty ? note.type : note.type + " · " + folder
        return ZStack(alignment: .topTrailing) {
            Button { choose(open) } label: {
                VStack(alignment: .leading, spacing: 9) {
                    HStack(spacing: 8) {
                        NoteIcon(value: note.noteIcon, fallbackType: note.type)
                        Text(verbatim: detail).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
                    }
                    .padding(.trailing, 32)
                    Text(verbatim: text.title).font(tablet ? .headline : .title2.bold()).lineLimit(2)
                    if !text.snippet.isEmpty {
                        Text(verbatim: text.snippet).font(.subheadline).lineSpacing(3).lineLimit(3)
                    }
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(tablet ? 14 : 20)
                .contentShape(Rectangle())
            }
            .accessibilityIdentifier("preview.open")
            Button { dismiss() } label: {
                PhosphorMark("x", size: 17).foregroundStyle(.secondary).toolbarHitArea()
            }
            .keyboardShortcut(.cancelAction)
            .accessibilityLabel(tr("window.close"))
            .accessibilityIdentifier("preview.close")
        }
        .buttonStyle(.plain)
        .background(Color(uiColor: .secondarySystemGroupedBackground),
                    in: RoundedRectangle(cornerRadius: tablet ? 16 : 25))
    }

    private var actions: some View {
        VStack(spacing: 0) {
            if let select, model.canOrganizeSelection {
                action("select", "mobile.native.selectNote", icon: "list-checks") { choose(select) }
            }
            action("properties", "inspector.title.properties", icon: "info") { choose(inspect) }
                .disabled(model.busy)
            if !note.invalidFrontmatter { favorite }
            if canMoveFavorite && !note.invalidFrontmatter { favoriteOrder }
            action("move", "command.note.moveToFolder", icon: "folder") {
                choose { model.fileAction = .move(note.path) }
            }
            .disabled(model.busy || model.syncing)
            action("share", "sharing.share.button", icon: "export") {
                readingCopy = true
            }
            if !note.invalidFrontmatter { filing }
            action("delete", "mobile.native.moveToTrash", icon: "trash", destructive: true) { choose(delete) }
        }
        .disabled(readingCopy)
        .buttonStyle(.plain)
        .background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16))
    }

    private func prepareCopy() async {
        defer { readingCopy = false }
        if let editor {
            export = model.snapshotForExport(editor, format: .markdown)
            shareFailed = export == nil
            return
        }
        guard let disk = model.disk else {
            shareFailed = true
            return
        }
        let copy = try? await NoteExport.checkedMarkdown(note, on: disk)
        guard !Task.isCancelled, model.disk === disk else { return }
        guard let copy, editor == nil, model.library[note.path]?.source.utf8.elementsEqual(copy.bytes) == true else {
            shareFailed = true
            return
        }
        export = copy
    }

    private var favorite: some View {
        let starred = model.pendingRows.state(of: note).favorite
        let choice: SwipeChoice = starred ? .unfavorite : .favorite
        return action("favorite", choice.title, icon: choice.symbol) {
            choose { model.flag(note, "_favorite", enabled: !starred) }
        }
    }

    @ViewBuilder private var favoriteOrder: some View {
        // The list exposes these controls only while displaying the complete saved order.
        let rows = model.favoriteRows
        if let index = rows.firstIndex(where: { $0.path == note.path }) {
            action("moveFavoriteUp", "sidebar.action.moveFavoriteUp", icon: "arrow-up") {
                choose { model.moveFavorite(note.path, by: -1, in: rows) }
            }
            .disabled(index == rows.startIndex)
            action("moveFavoriteDown", "sidebar.action.moveFavoriteDown", icon: "arrow-down") {
                choose { model.moveFavorite(note.path, by: 1, in: rows) }
            }
            .disabled(index + 1 == rows.endIndex)
        }
    }

    @ViewBuilder private var filing: some View {
        let status = model.pendingRows.state(of: note)
        let organize = status.organized ? "command.note.markUnorganized" : "command.note.markOrganized"
        let archive: SwipeChoice = status.archived ? .restore : .archive
        action("organize", organize, icon: "tray") {
            choose { model.flag(note, "_organized", enabled: !status.organized) }
        }
        action("archive", archive.title, icon: archive.symbol) {
            choose { model.flag(note, "_archived", enabled: !status.archived) }
        }
    }

    private func action(
        _ id: String, _ key: String, icon: String, destructive: Bool = false, perform: @escaping () -> Void
    ) -> some View {
        Button(role: destructive ? .destructive : nil, action: perform) {
            HStack(spacing: 12) {
                PhosphorMark(icon).frame(width: 24)
                Text(tr(key)).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .foregroundStyle(destructive ? Color.red : Color.primary)
            .padding(.horizontal, 16)
            .padding(.vertical, 6)
            .frame(minHeight: 46)
            .contentShape(Rectangle())
        }
        .accessibilityIdentifier("preview." + id)
        .overlay(alignment: .bottom) {
            if !destructive { Divider().padding(.leading, 52) }
        }
    }

    private func inspect() {
        let vault = model.active?.id
        open()
        let reading = model.operation
        Task { @MainActor in
            await reading?.value
            guard model.active?.id == vault, model.failed == nil, model.editor?.note.path == note.path else { return }
            model.editor?.inspector = true
        }
    }

    // Let the presentation finish before showing another sheet or a confirmation dialog.
    private func choose(_ action: @escaping () -> Void) {
        let vault = model.active?.id
        next = {
            guard vault == model.active?.id, model.library[note.path] != nil else { return }
            action()
        }
        dismiss()
    }

    private func runAction() {
        let action = next
        next = nil
        action?()
    }
}
