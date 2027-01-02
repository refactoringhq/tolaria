import SwiftUI
import UIKit

struct MarkdownBlockSheet: View {
    @Bindable var session: MarkdownBlockSession
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let changed = session.hasChanges
        NavigationStack {
            VStack(spacing: 0) {
                if session.titles.count > 1 { targetPicker.disabled(changed) }
                switch session.category {
                case .table:
                    MarkdownTableGrid(table: $session.tables[session.selected], initial: session.initialCell)
                        .id(session.selected)
                case .source:
                    if session.sources[session.selected].kind == .whiteboard {
                        WhiteboardPanel(block: $session.sources[session.selected]).id(session.selected)
                    } else {
                        MarkdownSourcePanel(block: $session.sources[session.selected]).id(session.selected)
                    }
                }
            }
            .navigationTitle(session.creationTitle ?? tr(
                session.category == .table ? "editor.table.edit" : "editor.sourceBlock.edit"
            ))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("common.cancel"), role: .cancel) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(tr("common.save")) { session.save() }
                        .keyboardShortcut("s", modifiers: .command)
                        .disabled(!session.canSave)
                        .accessibilityIdentifier("note.block.save")
                }
            }
        }
        .onDisappear { session.resumeEditing() }
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(changed)
    }

    private var targetPicker: some View {
        let titles = session.titles
        return Picker(tr("editor.sourceBlock.content"), selection: $session.selected) {
            ForEach(titles.indices, id: \.self) { index in
                Text("\(index + 1) · \(titles[index])")
                    .lineLimit(1)
                    .tag(index)
            }
        }
        .pickerStyle(.menu)
        .accessibilityIdentifier("note.block.target")
        .padding(.bottom, 6)
    }
}

private struct MarkdownSourcePanel: View {
    @Binding var block: MarkdownSourceBlock
    @Environment(\.horizontalSizeClass) private var width

    var body: some View {
        VStack(spacing: 10) {
            if block.kind != .math { options }
            HStack {
                Text(tr("editor.sourceBlock.content")).font(.headline)
                Spacer()
                Button {
                    UIPasteboard.general.string = block.content
                } label: {
                    Image(phosphor: "copy").frame(width: 44, height: 44)
                }
                .accessibilityLabel(tr("editor.codeBlock.copy"))
            }
            editorLayout {
                if block.kind == .mermaid {
                    MarkdownPreview(kind: .mermaid, source: block.content)
                } else if block.kind == .math {
                    MarkdownPreview(kind: .displayMath, source: block.content)
                }
                LiteralSourceInput(content: $block.content)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .frame(maxWidth: .infinity, minHeight: 80, maxHeight: .infinity)
            }
        }
        .padding(.horizontal)
        .padding(.vertical, 12)
        .background(Color(uiColor: .systemGroupedBackground))
    }

    private var editorLayout: AnyLayout {
        width == .regular ? AnyLayout(HStackLayout(spacing: 12)) : AnyLayout(VStackLayout(spacing: 10))
    }

    private var options: some View {
        editorLayout {
            if block.kind == .code {
                field("editor.sourceBlock.language", $block.language)
            }
            field("editor.sourceBlock.metadata", $block.metadata)
        }
    }

    private func field(_ key: String, _ text: Binding<String>) -> some View {
        LabeledContent(tr(key)) {
            TextField(tr(key), text: text)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(.roundedBorder)
                .font(.system(.body, design: .monospaced))
                .accessibilityIdentifier(key)
        }
    }
}

/// Smart punctuation and replacement shortcuts must never alter pasted source.
struct LiteralSourceInput: UIViewRepresentable {
    @Binding var content: String

    func makeCoordinator() -> Coordinator { Coordinator(content: $content) }

    func makeUIView(context: Context) -> UITextView {
        let input = UITextView()
        input.font = UIFontMetrics.default.scaledFont(for: .monospacedSystemFont(ofSize: 15, weight: .regular))
        input.adjustsFontForContentSizeCategory = true
        input.textColor = .label
        input.backgroundColor = .secondarySystemGroupedBackground
        input.textContainerInset = UIEdgeInsets(top: 14, left: 10, bottom: 24, right: 10)
        input.smartDashesType = .no
        input.smartQuotesType = .no
        input.smartInsertDeleteType = .no
        input.autocapitalizationType = .none
        input.autocorrectionType = .no
        input.spellCheckingType = .no
        input.keyboardDismissMode = .interactive
        input.accessibilityLabel = tr("editor.sourceBlock.content")
        input.accessibilityIdentifier = "note.source.content"
        input.delegate = context.coordinator
        return input
    }

    func updateUIView(_ input: UITextView, context: Context) {
        context.coordinator.content = $content
        guard input.markedTextRange == nil, !input.text.utf8.elementsEqual(content.utf8) else { return }
        input.text = content
    }

    @MainActor
    final class Coordinator: NSObject, UITextViewDelegate {
        var content: Binding<String>
        init(content: Binding<String>) { self.content = content }

        func textViewDidChange(_ textView: UITextView) {
            if textView.markedTextRange == nil { content.wrappedValue = textView.text }
        }
    }
}
