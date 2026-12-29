import SwiftUI

struct InspectorInfo: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession

    var body: some View {
        let note = editor.note
        Section(tr("inspector.info.title")) {
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: note.title).font(.headline).lineLimit(3)
                Text(verbatim: note.path).font(.footnote).foregroundStyle(.libraryDetail)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
            if !note.invalidFrontmatter { NoteIconRow(editor: editor) }
            if let vault = model.active {
                LabeledContent(tr("inspector.properties.workspace"), value: vault.label)
            }
            LabeledContent(tr("inspector.info.created")) {
                if let created = note.created {
                    Text(created, format: .dateTime.month().day().year().hour().minute())
                } else {
                    Text(verbatim: "–")
                }
            }
            .accessibilityIdentifier("property-row-created")
            LabeledContent(tr("inspector.info.modified")) {
                Text(note.modified, format: .dateTime.month().day().year().hour().minute())
            }
            InspectorWords(text: note.body)
            LabeledContent(tr("inspector.info.size")) {
                Text(Int64(note.source.utf8.count), format: .byteCount(style: .file))
            }
        }
    }
}

private struct InspectorWords: View {
    let text: String
    @State private var result: (text: String, count: Int)?

    var body: some View {
        LabeledContent(tr("inspector.info.words")) {
            if let result, result.text == text {
                Text(result.count, format: .number)
            } else {
                Text(verbatim: "–")
            }
        }
        .task(id: text) {
            guard result?.text != text else { return }
            let input = text
            let count = try? await ReaderWork.run { try InspectorWordCount.count(input) }
            if let count, !Task.isCancelled { result = (input, count) }
        }
    }
}
