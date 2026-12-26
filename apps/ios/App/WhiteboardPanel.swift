import SwiftUI

struct WhiteboardPanel: View {
    @Binding var block: MarkdownSourceBlock
    @State private var summary: BoardSummary?
    @State private var selection: BoardLabel?
    @State private var failed = false

    var body: some View {
        let source = block.content
        Form {
            Section {
                dimension(.width, "editor.whiteboard.width")
                dimension(.height, "editor.whiteboard.height")
            }
            if let summary, summary.source.utf8.elementsEqual(source.utf8) { controls(summary) }
            Section(tr("editor.whiteboard.snapshot")) {
                LiteralSourceInput(content: $block.content)
                    .frame(minHeight: 210)
                    .accessibilityLabel(tr("editor.whiteboard.snapshot"))
            }
        }
        .task(id: source) { await refresh(source) }
        .sheet(item: $selection) { item in
            BoardLabelEditor(label: item) { text in
                change { board in
                    if let key = item.identifier { return board.updating(key, text: text) }
                    return board.adding(text)
                }
            }
        }
        .alert(tr("mobile.vaults.saveFailed"), isPresented: $failed) {
            Button(tr("common.done"), role: .cancel) {}
        }
    }

    private func dimension(_ key: WhiteboardAttribute, _ title: String) -> some View {
        let binding = Binding(get: { block.boardAttribute(key) ?? "" },
                              set: { block.setBoardAttribute(key, to: $0) })
        return LabeledContent(tr(title)) {
            TextField(key == .height ? "520" : "", text: binding)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .multilineTextAlignment(.trailing)
                .accessibilityIdentifier("note.board." + key.rawValue)
        }
    }

    @ViewBuilder private func controls(_ summary: BoardSummary) -> some View {
        if let drawing = summary.drawing {
            Section { WhiteboardCanvas(drawing: drawing) }
        } else if summary.unsupported {
            Section { Label(tr("editor.whiteboard.errorTitle"), systemImage: "doc.text") }
        }
        if summary.compatible {
            Section(tr("inspector.properties.valueKind.text")) {
                ForEach(summary.labels) { item in
                    Button { selection = item } label: {
                        Label(item.title, systemImage: "pencil").lineLimit(3)
                    }
                    .swipeActions(allowsFullSwipe: false) {
                        Button(tr("common.remove"), systemImage: "trash", role: .destructive) {
                            if let key = item.identifier { change { $0.removing(key) } }
                        }
                    }
                }
                Button(tr("inspector.relationship.add"), systemImage: "plus") {
                    selection = BoardLabel(identifier: nil, text: "")
                }
                .accessibilityIdentifier("note.board.add")
            }
        }
    }

    private func refresh(_ source: String) async {
        try? await Task.sleep(for: .milliseconds(150))
        guard !Task.isCancelled else { return }
        let result = await Task.detached(priority: .userInitiated) { BoardSummary(source) }.value
        if !Task.isCancelled { summary = result }
    }

    private func change(_ operation: (WhiteboardSnapshot) -> String?) {
        guard let board = WhiteboardSnapshot(block.content), let content = operation(board) else {
            failed = true
            return
        }
        block.content = content
    }
}

private struct BoardSummary: Sendable {
    let source: String
    let compatible: Bool
    let unsupported: Bool
    let drawing: WhiteboardDrawing?
    let labels: [BoardLabel]

    init(_ source: String) {
        self.source = source
        let board = WhiteboardSnapshot(source)
        compatible = board != nil
        drawing = board.flatMap(WhiteboardDrawing.init)
        unsupported = board?.items.contains(where: { $0.kind == "shape" }) ?? true
        labels = board?.textShapes.map { BoardLabel(identifier: $0.id, text: $0.text) } ?? []
    }
}

private struct BoardLabel: Identifiable, Sendable {
    let identifier: String?
    let text: String
    var id: String { identifier ?? "" }
    @MainActor var title: String { text.isEmpty ? tr("inspector.properties.valueKind.text") : text }
}

private struct BoardLabelEditor: View {
    @Environment(\.dismiss) private var dismiss
    let label: BoardLabel
    let commit: (String) -> Void
    @State private var draft: String

    init(label: BoardLabel, commit: @escaping (String) -> Void) {
        self.label = label
        self.commit = commit
        _draft = State(initialValue: label.text)
    }

    private var canCommit: Bool {
        draft != label.text && !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var body: some View {
        NavigationStack {
            TextEditor(text: $draft)
                .padding()
                .accessibilityIdentifier("note.board.text")
                .navigationTitle(tr("inspector.properties.valueKind.text"))
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(tr("common.cancel")) { dismiss() }
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        Button(tr("common.save")) {
                            commit(draft)
                            dismiss()
                        }
                            .disabled(!canCommit)
                    }
                }
        }
        .presentationDetents([.medium, .large])
        .interactiveDismissDisabled(draft != label.text)
    }
}
