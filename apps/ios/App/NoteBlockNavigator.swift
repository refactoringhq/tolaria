import SwiftUI

struct NoteJumpButton: View {
    @ObservedObject var tools: NoteEditorTools

    var body: some View {
        Button {
            tools.outline(anchored: true)
        } label: {
            PhosphorMark("list-bullets", size: 20)
                .foregroundStyle(Color.libraryDetail)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(tr("tableOfContents.jump"))
        .accessibilityIdentifier("note.jump")
        .popover(isPresented: $tools.outlinePopover) {
            NoteBlockNavigator(tools: tools)
                .frame(idealWidth: 360, idealHeight: 470)
                .presentationCompactAdaptation(.sheet)
        }
    }
}

struct NoteBlockNavigator: View {
    @ObservedObject var tools: NoteEditorTools
    @State private var outline: NoteOutline?
    @State private var allBlocks = false

    var body: some View {
        NavigationStack {
            Group {
                if let outline {
                    contents(outline)
                } else {
                    ProgressView().task { await load() }
                }
            }
            .navigationTitle(tr("tableOfContents.jump"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("tableOfContents.close"), phosphor: "x") { tools.closeOutline() }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .workspaceSheet()
    }

    private func load() async {
        let result = await tools.loadOutline()
        guard !Task.isCancelled else { return }
        guard let result else { tools.closeOutline(); return }
        allBlocks = result.showsBlocksByDefault
        outline = result
    }

    private func contents(_ snapshot: NoteOutline) -> some View {
        let items = allBlocks ? snapshot.blocks : snapshot.items
        return VStack(spacing: 0) {
            Picker(tr("tableOfContents.navLabel"), selection: $allBlocks) {
                Text(tr("tableOfContents.sections")).tag(false)
                Text(tr("tableOfContents.allBlocks")).tag(true)
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            List(items.indices, id: \.self) { index in
                row(items[index], number: index, in: snapshot)
            }
            .id(allBlocks)
            .listStyle(.plain)
            .overlay {
                if items.isEmpty {
                    let key = allBlocks ? "mobile.native.previewEmpty" : "tableOfContents.empty"
                    PhosphorUnavailable(tr(key), phosphor: "list-bullets")
                }
            }
            Divider()
            NavigationLink {
                EditorExamples()
            } label: {
                Label(tr("tableOfContents.examples"), phosphor: "book-open")
                    .font(.subheadline.weight(.medium))
                    .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                    .padding(.horizontal, 20)
                    .contentShape(Rectangle())
            }
            .accessibilityIdentifier("note.jump.examples")
        }
    }

    private func row(_ item: NoteOutline.Item, number: Int, in snapshot: NoteOutline) -> some View {
        Button {
            if !tools.jump(to: item, in: snapshot) { outline = nil }
        } label: {
            HStack(spacing: 10) {
                Text(verbatim: item.level > 0 ? "H\(item.level)" : String(number))
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
                    .frame(minWidth: 24)
                Text(verbatim: item.label)
                    .font(.body.weight(item.level > 0 ? .medium : .regular))
                    .lineLimit(1)
                    .foregroundStyle(.primary)
            }
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 16))
        .listRowSeparator(.hidden)
        .accessibilityIdentifier("note.jump.row.\(item.id)")
    }
}

private extension NoteOutline.Item {
    var label: String {
        switch kind {
        case .heading: return title.isEmpty ? tr("tableOfContents.untitledHeading") : title
        case .text: return title.isEmpty ? MarkdownAction.paragraph.label : title
        case .rule: return MarkdownAction.divider.label
        case .table: return caption(.table)
        case .source(.code): return caption(.codeBlock)
        case .source(.math): return MarkdownAction.mathBlock.label
        case .source(.whiteboard): return MarkdownAction.whiteboard.label
        case .source(.mermaid): return MarkdownAction.mermaid.label
        }
    }

    private func caption(_ action: MarkdownAction) -> String {
        title.isEmpty ? action.label : action.label + " · " + title
    }
}
