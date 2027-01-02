import SwiftUI

struct CompareNoteCommand: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession
    @Binding var request: NoteComparisonRequest?

    var body: some View {
        if UIDevice.current.userInterfaceIdiom == .pad {
            Button(tr("mobile.compare.choose"), phosphor: "columns") {
                request = NoteComparisonRequest(editor, in: model)
            }
            .disabled(model.busy || model.syncing || editor.hasConflict || (editor.pristine && model.comparison == nil))
            .accessibilityIdentifier("note.compare")
        }
    }
}

struct NoteComparisonPanel: ViewModifier {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.tabletEditorWidth) private var tabletWidth
    let editor: EditorSession
    @Binding var request: NoteComparisonRequest?

    func body(content: Content) -> some View {
        Group {
            if let comparison = visibleComparison {
                GeometryReader { proxy in
                    panes(comparison.reference, content: content, size: proxy.size)
                }
            } else {
                content
            }
        }
        .defersVaultChange(while: request != nil)
        .sheet(item: $request) { selection in
            ComparisonPicker(request: selection)
                .releaseNoteKeyboard(editor)
                .workspaceSheet()
        }
    }

    private func panes(_ note: Note, content: Content, size: CGSize) -> some View {
        let wide = size.width >= 720 && !textSize.isAccessibilitySize
        let layout = wide ? AnyLayout(HStackLayout(spacing: 0)) : AnyLayout(VStackLayout(spacing: 0))
        let width = min(480, size.width * 0.43)
        return layout {
            reference(note).frame(width: wide ? width : nil, height: wide ? nil : size.height * 0.36)
            Color(uiColor: .separator).frame(width: wide ? 0.5 : nil, height: wide ? nil : 0.5)
            content.environment(\.tabletEditorWidth, wide ? size.width - width : tabletWidth)
        }
    }

    private var visibleComparison: NoteComparison? {
        guard model.editor === editor, let comparison = model.comparison,
              comparison.vault == model.active else { return nil }
        return comparison
    }

    private func reference(_ note: Note) -> some View {
        VStack(spacing: 0) {
            HStack(spacing: 4) {
                NoteIcon(value: note.noteIcon, fallbackType: note.type)
                Text(verbatim: note.title)
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Button {
                    request = NoteComparisonRequest(editor, in: model)
                } label: { PhosphorMark("arrows-left-right").toolbarHitArea() }
                    .accessibilityLabel(tr("mobile.compare.choose"))
                    .accessibilityIdentifier("comparison.switch")
                Button { model.closeComparison() } label: { PhosphorMark("x").toolbarHitArea() }
                    .accessibilityLabel(tr("mobile.compare.close"))
                    .accessibilityIdentifier("comparison.close")
            }
            .disabled(model.busy || model.syncing)
            .padding(.leading, 16)
            .padding(.trailing, 6)
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    Label(tr("mobile.compare.reference"), phosphor: "lock-simple")
                        .font(.footnote.weight(.medium)).foregroundStyle(.secondary)
                    Text(verbatim: note.source)
                        .font(.body)
                        .lineSpacing(5)
                        .textSelection(.enabled)
                        .accessibilityIdentifier("comparison.reference")
                        .padding(16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(.background, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .padding(.horizontal, 16)
                .padding(.bottom)
            }
        }
        .background(Color(uiColor: .secondarySystemBackground))
    }
}

private struct ComparisonPicker: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var search = ""
    let request: NoteComparisonRequest

    var body: some View {
        NavigationStack {
            candidates
                .navigationTitle(tr("mobile.compare.title"))
                .navigationBarTitleDisplayMode(.inline)
                .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always),
                            prompt: tr("noteList.searchAction"))
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(tr("common.cancel")) { dismiss() }
                    }
                }
        }
        .onChange(of: model.active?.id) { dismiss() }
        .onChange(of: model.editor?.id) { dismiss() }
    }

    @ViewBuilder private var candidates: some View {
        let pending = model.pendingRows
        let notes = model.library.notes.filter {
            $0.path != request.referencePath && !$0.isAttachment && !TypeName($0.type).isDefinition
                && !pending.state(of: $0).removed
        }
        let query = search.trimmingCharacters(in: .whitespacesAndNewlines)
        let results = query.isEmpty ? notes : notes.filter {
            $0.title.localizedStandardContains(query) || $0.path.localizedStandardContains(query)
        }
        if notes.isEmpty {
            TolariaEmptyState(tr("mobile.compare.none"), phosphor: "columns") {
                Button(tr("command.note.newNote")) { pick(nil) }
                    .buttonStyle(.borderedProminent)
                    .accessibilityIdentifier("comparison.new")
            }
        } else if results.isEmpty {
            ContentUnavailableView.search(text: query)
        } else {
            List(results) { note in
                Button { pick(note) } label: {
                    HStack(spacing: 12) {
                        NoteIcon(value: note.noteIcon, fallbackType: note.type)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: note.title).lineLimit(2)
                            Text(verbatim: note.path).font(.footnote).foregroundStyle(.secondary)
                                .lineLimit(1).truncationMode(.middle)
                        }
                        Spacer()
                        if note.path == request.path { PhosphorMark("check").foregroundStyle(.tint) }
                    }
                    .foregroundStyle(.primary)
                    .contentShape(Rectangle())
                }
                .accessibilityAddTraits(note.path == request.path ? .isSelected : [])
                .accessibilityIdentifier("comparison.choice." + note.path)
            }
            .listStyle(.insetGrouped)
        }
    }

    private func pick(_ note: Note?) {
        dismiss()
        model.compare(with: note, request: request)
    }
}
