import SwiftUI

struct ReadingSource: View {
    let source: MarkdownSourceBlock
    let actions: ReadingActions

    var body: some View {
        switch source.kind {
        case .math:
            DisplayEquation(source: source.content, editable: actions.editable, open: openSource)
                .accessibilityIdentifier("note.reader.block.\(source.range.location)")
        case .whiteboard:
            card { ReadingBoard(source: source.content) }
        case .mermaid:
            card { ReadingOfflinePreview(kind: .mermaid, source: source.content) }
        case .code:
            card { ReadingLiteral(content: source.content) }
        }
    }

    private func openSource() {
        actions.block(.source, source.range.location)
    }

    private func card<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(verbatim: title).font(.caption.weight(.medium)).foregroundStyle(.secondary)
                Spacer()
                if actions.editable {
                    Button(tr("editor.sourceBlock.edit"), phosphor: "pencil", action: openSource)
                        .labelStyle(.iconOnly)
                        .frame(minWidth: 44, minHeight: 44)
                        .accessibilityIdentifier("note.reader.block.\(source.range.location)")
                }
            }
            content()
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 12))
    }

    private var title: String {
        switch source.kind {
        case .code: source.language.isEmpty ? tr("editor.formatting.codeBlock") : source.language
        case .mermaid: tr("editor.formatting.mermaid")
        case .math: tr("editor.slash.math")
        case .whiteboard: tr("editor.formatting.whiteboard")
        }
    }
}

struct ReadingLiteral: View {
    let content: String

    var body: some View {
        ScrollView(.horizontal) {
            Text(verbatim: content)
                .font(.system(.callout, design: .monospaced))
                .textSelection(.enabled)
                .fixedSize(horizontal: true, vertical: false)
                .padding(.bottom, 6)
        }
    }
}

private struct ReadingBoard: View {
    let source: String
    @State private var drawing: WhiteboardDrawing?

    var body: some View {
        Group {
            if let drawing {
                WhiteboardCanvas(drawing: drawing)
                    .accessibilityValue(drawing.marks.map(\.text).filter { !$0.isEmpty }.joined(separator: ", "))
            } else {
                ReadingLiteral(content: source)
            }
        }
        .task(id: source) {
            drawing = nil
            let rendered = await Task.detached(priority: .utility) {
                WhiteboardSnapshot(source).flatMap(WhiteboardDrawing.init)
            }.value
            if !Task.isCancelled { drawing = rendered }
        }
    }
}

private struct ReadingOfflinePreview: View {
    let kind: PreviewKind
    let source: String
    @State private var rendered = false

    var body: some View {
        VStack {
            MarkdownPreview(kind: kind, source: source)
                .fixedSize(horizontal: false, vertical: true)
                .onGeometryChange(for: Bool.self) { $0.size.height > 0 } action: { rendered = $0 }
            if !rendered { ReadingLiteral(content: source) }
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: source))
    }
}

struct ReadingFormula: View {
    let equation: ReadingEquation
    let actions: ReadingActions

    var body: some View {
        DisplayEquation(source: equation.source, editable: actions.editable) {
            actions.math(equation)
        }
    }
}

private struct DisplayEquation: View {
    let source: String
    let editable: Bool
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            ReadingOfflinePreview(kind: .displayMath, source: source)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: source))
        .disabled(!editable)
    }
}

struct ReadingEquationSheet: View {
    @Environment(\.dismiss) private var dismiss
    let document: ReadingDocument
    let equation: ReadingEquation
    let change: (ReadingChange) -> Void
    @State private var value: String
    @FocusState private var focused: Bool

    init(document: ReadingDocument, equation: ReadingEquation, change: @escaping (ReadingChange) -> Void) {
        self.document = document
        self.equation = equation
        self.change = change
        _value = State(initialValue: equation.source)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section(tr("editor.slash.math")) {
                    TextField(tr("editor.sourceBlock.content"), text: $value, axis: .vertical)
                        .font(.system(.body, design: .monospaced))
                        .autocorrectionDisabled().textInputAutocapitalization(.never)
                        .focused($focused)
                        .accessibilityIdentifier("note.reader.math.text")
                }
                Section(tr("mobile.native.preview")) {
                    MarkdownPreview(kind: equation.display ? .displayMath : .inlineMath, source: value)
                }
            }
            .navigationTitle(tr("editor.slash.math"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { actions }
            .onAppear { focused = true }
        }
        .presentationDetents([.medium, .large])
        .interactiveDismissDisabled(changed)
    }

    private var changed: Bool { !value.utf8.elementsEqual(equation.source.utf8) }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel")) { dismiss() }
        }
        ToolbarItem(placement: .confirmationAction) {
            let edit = changed ? document.replace(equation, with: value) : nil
            Button(tr("common.save")) {
                if let edit { change(edit) }
                dismiss()
            }
            .disabled(edit == nil)
            .accessibilityIdentifier("note.reader.math.save")
        }
    }
}
