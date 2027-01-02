import SwiftUI

private extension MarkdownCallout.Tone {
    var title: String { tr("editor.slash.callout." + rawValue) }

    var ink: UIColor {
        switch self {
        case .tip: .systemBlue
        case .note: .systemTeal
        case .important: .systemPurple
        case .warning: .systemOrange
        case .caution: .systemRed
        }
    }
}

extension MarkdownCallout {
    /// Keep every original character in TextKit. Raw mode bypasses these display attributes.
    @MainActor func decorate(in storage: NSTextStorage, editing: Bool) {
        let label = NSRange(location: range.location + 2, length: range.length - 3)
        let font = UIFont.preferredFont(forTextStyle: .footnote)
        if !editing {
            storage.addAttributes([.foregroundColor: UIColor.clear, .font: UIFont.systemFont(ofSize: 0.1)],
                                  range: range)
        }
        storage.addAttributes([.font: UIFont.systemFont(ofSize: font.pointSize, weight: .semibold),
                               .foregroundColor: tone.ink, .backgroundColor: tone.ink.withAlphaComponent(0.12)],
                              range: label)
    }
}

struct ReadingCallout<Content: View>: View {
    let tone: MarkdownCallout.Tone
    @ViewBuilder let content: () -> Content

    var body: some View {
        let accent = Color(uiColor: tone.ink)
        let outline = RoundedRectangle(cornerRadius: 12, style: .continuous)
        VStack(alignment: .leading, spacing: 6) {
            Text(tone.title).font(.footnote.weight(.semibold)).foregroundStyle(accent)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(15)
        .background(accent.opacity(0.08), in: outline)
        .overlay { outline.strokeBorder(accent.opacity(0.24), lineWidth: 1) }
    }
}

@Observable @MainActor
final class CalloutSelection {
    private(set) var marker: MarkdownCallout?

    func refresh(_ input: MarkdownTextInput, tokens: [MarkdownToken], raw: Bool) {
        let next = raw ? nil : MarkdownCallout.at(input.selectedRange.location, in: input.text, tokens: tokens)
        if marker != next { marker = next }
    }
}

struct CalloutStyleMenu: View {
    let tools: NoteEditorTools
    let editor: EditorSession

    var body: some View {
        if let coordinator = tools.editor, let input = coordinator.input, !coordinator.sourceMode,
           let marker = tools.callout.marker {
            let snapshot = editor.text
            Menu(tr("editor.callout.style"), phosphor: "paint-brush") {
                ForEach(MarkdownCallout.Tone.allCases, id: \.self) { choice in
                    Button(choice.title, phosphor: marker.tone == choice ? "check" : "circle") {
                        guard coordinator === tools.editor, coordinator.input === input, input.isEditable,
                              input.markedTextRange == nil, !editor.suspended, !editor.raw, !editor.reading,
                              !coordinator.sourceMode, snapshot.utf8.elementsEqual(input.text.utf8),
                              snapshot.utf8.elementsEqual(editor.text.utf8),
                              marker == MarkdownCallout.at(input.selectedRange.location, in: snapshot,
                                                           tokens: coordinator.style.tokens),
                              let edit = marker.changing(to: choice, in: snapshot) else { return }
                        coordinator.apply(edit)
                    }
                    .accessibilityIdentifier("note.callout." + choice.rawValue)
                    .accessibilityAddTraits(marker.tone == choice ? .isSelected : [])
                }
            }
            .accessibilityIdentifier("note.callout.style")
        }
    }
}
