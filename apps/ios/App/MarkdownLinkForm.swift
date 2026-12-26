import SwiftUI

struct MarkdownLinkForm: View {
    private enum Field { case label, destination }

    let session: MarkdownLinkSession
    @Environment(\.dismiss) private var dismiss
    @FocusState private var focus: Field?
    @State private var label: String
    @State private var destination: String
    @State private var failed = false

    init(session: MarkdownLinkSession) {
        self.session = session
        _label = State(initialValue: session.draft.label)
        _destination = State(initialValue: session.draft.destination)
    }

    private var change: MarkdownEdit? { session.changes(label, destination: destination) }

    private var modified: Bool {
        !session.draft.label.utf8.elementsEqual(label.utf8) ||
            !session.draft.destination.utf8.elementsEqual(destination.utf8)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    field(tr("mobile.native.linkTitle"), value: $label, focus: .label)
                        .accessibilityIdentifier("note.link.label")
                    field(tr("mobile.native.linkTarget"), value: $destination, focus: .destination)
                        .keyboardType(session.draft.wiki ? .default : .URL)
                        .accessibilityIdentifier("note.link.target")
                } footer: {
                    if failed || (modified && !destination.isEmpty && change == nil) {
                        Text(tr("mobile.native.linkUnavailable")).foregroundStyle(.red)
                    }
                }
                if session.draft.wiki { suggestions }
                if session.draft.existing {
                    Section {
                        Button(tr("common.remove"), systemImage: "minus.circle") {
                            session.unlink()
                            dismiss()
                        }
                        .accessibilityIdentifier("note.link.remove")
                    }
                }
            }
            .navigationTitle(tr(session.draft.existing ? "mobile.native.editLink" : "mobile.native.insertLink"))
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar { actions }
            .onAppear { focus = .destination }
            .onDisappear { session.restore() }
        }
        .presentationDetents([.medium, .large])
        .interactiveDismissDisabled(modified)
    }

    private func field(_ title: String, value: Binding<String>, focus field: Field) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(title).font(.footnote.weight(.medium)).foregroundStyle(.secondary)
                .accessibilityHidden(true)
            TextField(title, text: value)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($focus, equals: field)
                .submitLabel(field == .label ? .next : .done)
                .onSubmit {
                    if field == .label { focus = .destination } else { save() }
                }
        }
    }

    @ViewBuilder private var suggestions: some View {
        let choices = session.candidates(destination)
        if !choices.isEmpty {
            Section(tr("editor.formatting.wikilink")) {
                ForEach(choices, id: \.insertion) { choice in
                    Button {
                        destination = String(choice.insertion.dropFirst(2).dropLast(2))
                        focus = nil
                    } label: {
                        Label(choice.title, systemImage: "doc.text")
                    }
                }
            }
        }
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel")) { dismiss() }
                .keyboardShortcut(.cancelAction)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(tr("common.save"), action: save)
                .keyboardShortcut(.defaultAction)
                .disabled(change == nil)
                .accessibilityIdentifier("note.link.save")
        }
    }

    private func save() {
        guard let change else { return }
        guard session.commit(change) else { failed = true; return }
        dismiss()
    }
}
