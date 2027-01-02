import SwiftUI

/// Each visit owns a scratch copy. No session, note identifier or vault is passed in.
struct EditorExamples: View {
    @State private var draft = Self.sample
    @State private var raw = false
    @State private var discarding = false
    @State private var revision = 0

    var body: some View {
        ExampleInput(draft: $draft, raw: raw)
            .id(revision)
            .navigationTitle(tr("tableOfContents.examples"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItemGroup(placement: .primaryAction) {
                    if !draft.utf8.elementsEqual(Self.sample.utf8) { reset }
                    Button(tr(raw ? "editor.toolbar.rawReturn" : "editor.toolbar.rawOpen"),
                           phosphor: raw ? "eye" : "code") { raw.toggle() }
                        .accessibilityIdentifier("note.jump.source")
                }
            }
    }

    private var reset: some View {
        Button(tr("noteList.changes.discardChanges"), phosphor: "arrow-clockwise") { discarding = true }
            .accessibilityIdentifier("note.jump.reset")
            .confirmationDialog(tr("noteList.changes.discardChanges"), isPresented: $discarding,
                                titleVisibility: .visible) {
                Button(tr("noteList.changes.discard"), role: .destructive) {
                    draft = Self.sample
                    revision += 1 // A fresh input also clears local undo history and collapsed sections.
                }
                Button(tr("common.cancel"), role: .cancel) {}
            }
    }

    private static let sample = """
    # \(tr("tableOfContents.examples"))

    > [!TIP] \(tr("editor.callout.example"))

    **\(MarkdownAction.bold.label)** · *\(MarkdownAction.italic.label)* · ~~\(MarkdownAction.strikethrough.label)~~
    ==\(MarkdownAction.highlight.label)== · `\(MarkdownAction.code.label)` · [[\(MarkdownAction.wikilink.label)]]

    ## \(MarkdownAction.heading2.label)
    ### \(MarkdownAction.heading3.label)
    #### \(MarkdownAction.heading4.label)
    ##### \(MarkdownAction.heading5.label)
    ###### \(MarkdownAction.heading6.label)

    > \(MarkdownAction.quote.label)

    - \(MarkdownAction.bulletList.label)
      - \(MarkdownAction.indent.label)
    1. \(MarkdownAction.orderedList.label)
    - [ ] \(MarkdownAction.taskList.label)
    - [x] \(tr("common.done"))

    ***

    ## \(MarkdownAction.table.label)

    | \(MarkdownAction.date.label) | \(MarkdownAction.time.label) |
    | --- | ---: |
    | 2027-01-02 | 09:00 |
    | 2027-01-03 | 10:30 |

    ## \(MarkdownAction.codeBlock.label)

    ```swift
    let values = [1, 2, 3]
    print(values.reduce(0, +))
    ```

    ## \(MarkdownAction.mathBlock.label)

    $a^2 + b^2 = c^2$

    $$
    c = \\sqrt{a^2 + b^2}
    $$

    ## \(MarkdownAction.mermaid.label)

    ```mermaid
    flowchart LR
      A --> B
      A --> C
      B --> D
      C --> D
    ```

    ## \(MarkdownAction.whiteboard.label)

    ```tldraw id="sample" height="160"
    {"store":{
      "a":{"typeName":"shape","type":"geo","x":0,"y":0,"props":{"w":140,"h":95,"color":"blue"}},
      "b":{"typeName":"shape","type":"geo","x":100,"y":45,"props":{"geo":"ellipse","w":105,"h":105,"color":"orange"}}
    }}
    ```
    """
}

/// Reuse the note renderer, keeping vault links, attachments and clipboard actions out of the guide.
private struct ExampleInput: UIViewRepresentable {
    @Binding var draft: String
    let raw: Bool
    var typography = EditorTypographyPreferences()

    func makeCoordinator() -> Coordinator { Coordinator(owner: self) }

    func makeUIView(context: Context) -> MarkdownTextInput {
        let input = MarkdownTextInput(frame: .zero, textContainer: nil)
        input.text = draft
        input.isEditable = true
        input.backgroundColor = .clear
        input.textContainer.lineFragmentPadding = 0
        input.textContainerInset = UIEdgeInsets(top: 2, left: 24, bottom: 76, right: 24)
        input.keyboardDismissMode = .interactive
        input.adjustsFontForContentSizeCategory = true
        input.smartDashesType = .no
        input.smartQuotesType = .no
        input.autocorrectionType = .no
        input.accessibilityIdentifier = "note.jump.sample"
        input.accessibilityLabel = tr("tableOfContents.examples")
        context.coordinator.install(on: input)
        return input
    }

    func updateUIView(_ input: MarkdownTextInput, context: Context) {
        context.coordinator.update(self, in: input)
    }

    static func dismantleUIView(_ input: MarkdownTextInput, coordinator: Coordinator) {
        input.delegate = nil
        input.onCompositionEnd = nil
        input.inputAccessoryView = nil
    }

    @MainActor
    final class Coordinator: NSObject, UITextViewDelegate {
        private var owner: ExampleInput
        private let style = MarkdownAppearance()
        private weak var input: MarkdownTextInput?
        private var applying = false

        init(owner: ExampleInput) { self.owner = owner }

        func install(on view: MarkdownTextInput) {
            input = view
            view.delegate = self
            view.onCompositionEnd = { [weak self] in self?.publish() }
            view.onTask = { [weak self] in self?.toggle($0) }
            view.onShortcut = { [weak self] command in
                if case .apply(let action, _) = command { self?.format(action) }
            }
            view.inputAccessoryView = keyboard()
            let changes: [UITrait] = [UITraitPreferredContentSizeCategory.self, UITraitHorizontalSizeClass.self]
            view.registerForTraitChanges(changes) { [weak self] (view: MarkdownTextInput, _: UITraitCollection) in
                self?.render(view)
            }
        }

        func update(_ next: ExampleInput, in view: MarkdownTextInput) {
            let needsLayout = !style.initialized || owner.raw != next.raw
            owner = next
            if needsLayout || style.typography != next.typography.value { render(view) }
        }

        private func render(_ view: MarkdownTextInput) {
            guard view.markedTextRange == nil else { return }
            style.typography = owner.typography.value
            style.rebuild(view, source: owner.raw)
        }

        private func publish() {
            guard let input, !applying, !style.painting, input.markedTextRange == nil else { return }
            owner.draft = input.text
            render(input)
        }

        func textViewDidChange(_ textView: UITextView) { publish() }

        func textViewDidChangeSelection(_ textView: UITextView) {
            if !applying { style.revealSelection(textView) }
        }

        func textViewDidBeginEditing(_ textView: UITextView) { refreshFocus() }
        func textViewDidEndEditing(_ textView: UITextView) { refreshFocus() }

        private func refreshFocus() {
            guard let input else { return }
            style.refreshSections(input)
            style.revealSelection(input)
        }

        private func toggle(_ marker: MarkdownTaskMarker) {
            guard let input, !owner.raw, input.taskMarkers.contains(marker),
                  let edit = MarkdownEdit.toggleTask(in: input.text, at: marker.range.location) else { return }
            apply(edit, selection: input.selectedRange)
        }

        private func format(_ action: MarkdownAction) {
            guard let input, let edit = action.toolbarEdit(in: input.text, selection: input.selectedRange,
                                                          sourceMode: owner.raw,
                                                          placeholder: MarkdownPlaceholder(action.sourcePlaceholder))
            else { return }
            apply(edit, selection: edit.selection)
            input.scrollRangeToVisible(input.selectedRange)
        }

        private func apply(_ edit: MarkdownEdit, selection: NSRange) {
            guard let input, input.markedTextRange == nil, let range = input.textRange(for: edit.range) else { return }
            applying = true
            input.replace(range, withText: edit.replacement)
            input.selectedRange = selection
            applying = false
            publish()
        }
    }
}

private extension ExampleInput.Coordinator {
    func keyboard() -> UIToolbar {
        let bar = UIToolbar(frame: CGRect(x: 0, y: 0, width: 390, height: 44))
        bar.autoresizingMask = .flexibleWidth
        let insert = UIBarButtonItem(image: .phosphor("plus"), menu: UIMenu(children: MarkdownAction.blocks.map(item)))
        insert.accessibilityLabel = tr("editor.slash.insertBlock")
        let hide = UIBarButtonItem(image: .phosphor("keyboard"), primaryAction: UIAction { [weak self] _ in
            self?.input?.resignFirstResponder()
        })
        hide.accessibilityLabel = tr("editor.formatting.hideKeyboard")
        let formats: [MarkdownAction] = [.bold, .italic, .taskList]
        let buttons = formats.map { action in
            let button = UIBarButtonItem(image: action.suggestionIcon, primaryAction: item(action))
            button.accessibilityLabel = action.label
            return button
        }
        bar.items = [insert] + buttons + [UIBarButtonItem(systemItem: .flexibleSpace), hide]
        return bar
    }

    func item(_ action: MarkdownAction) -> UIAction {
        UIAction(title: action.label, image: action.suggestionIcon) { [weak self] _ in self?.format(action) }
    }
}
