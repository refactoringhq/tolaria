import SwiftUI

struct MarkdownLinkForm: View {
    private enum Field { case label, destination }
    private typealias Mode = MarkdownLinkDraft.Mode

    let session: MarkdownLinkSession
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @FocusState private var focus: Field?
    @State private var mode: Mode
    @State private var label: String
    @State private var note: String
    @State private var url: String
    @State private var search = ""
    @State private var selected: MarkdownNoteTarget?
    @State private var choosing: Bool
    @State private var failed = false

    init(session: MarkdownLinkSession) {
        self.session = session
        let draft = session.draft
        _mode = State(initialValue: session.retargeting ? .note : draft.mode)
        _label = State(initialValue: draft.label)
        _note = State(initialValue: draft.mode == .note ? draft.destination : "")
        _url = State(initialValue: draft.mode == .web ? draft.destination : "")
        _choosing = State(initialValue: session.retargeting)
    }

    private var picking: Bool { mode == .note && choosing }
    private var wiki: Bool { mode.usesWiki(for: session.draft) }
    private var reference: DocumentReference {
        DocumentReference(note, wiki: wiki ? model.library : nil)
    }

    private var selection: MarkdownNoteTarget? {
        guard mode == .note else { return nil }
        if let selected { return selected }
        guard !wiki, note.hasPrefix("../") else { return nil }
        return MarkdownNoteTarget.relative(note, from: session.sourcePath, in: model.referenceLinks)
    }

    private var fields: MarkdownLinkDraft.LinkFields {
        .init(label: label, destination: mode == .note ? note : url, mode: mode,
              selected: selection)
    }

    private var canSave: Bool { !picking && session.draft.canEdit(fields) }

    private var modified: Bool {
        let draft = session.draft
        return !draft.label.utf8.elementsEqual(label.utf8) ||
            !draft.destination.utf8.elementsEqual(fields.destination.utf8) || (!picking && mode != draft.mode)
    }

    var body: some View {
        NavigationStack {
            Form {
                Picker(tr("editor.formatting.link"), selection: $mode) {
                    Text(tr("menu.note")).tag(Mode.note)
                    Text(tr("mobile.native.webLink")).tag(Mode.web)
                }
                .pickerStyle(.segmented)
                .accessibilityIdentifier("note.link.mode")
                Section {
                    field(tr("mobile.native.linkTitle"), value: $label, focus: .label)
                        .accessibilityIdentifier("note.link.label")
                    targetField
                } footer: {
                    status
                }
                if mode == .note { suggestions }
                if session.draft.existing && !picking {
                    Section {
                        Button(tr("common.remove"), phosphor: "minus-circle") {
                            session.unlink()
                            dismiss()
                        }
                        .accessibilityIdentifier("note.link.remove")
                    }
                }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar { actions }
            .onAppear {
                focus = .destination
                if session.retargeting { model.state.telemetry.capture(.editor(.retargetLink)) }
            }
            .onChange(of: label) { failed = false }
            .onChange(of: mode) { failed = false; focus = .destination }
            .onDisappear { session.restore() }
        }
        .presentationDetents([.medium, .large])
        .interactiveDismissDisabled(modified)
    }

    @ViewBuilder private var status: some View {
        if failed || (!picking && modified && !fields.destination.isEmpty && !canSave) {
            Text(tr("mobile.native.linkUnavailable")).foregroundStyle(.red)
        } else if mode == .note && selected == nil {
            if picking || note.isEmpty {
                Text(tr("mobile.native.chooseNote"))
            } else if model.referenceLinks.destinationForReading(note.navigationTarget(wiki: wiki),
                                                                  from: session.sourcePath) == nil {
                Text(tr("mobile.native.unresolvedLink"))
            }
        }
    }

    private var title: String {
        if picking { return tr("mobile.native.changeTarget") }
        if session.draft.existing { return tr("mobile.native.editLink") }
        return tr(mode == .note ? "editor.slash.linkToNote" : "mobile.native.insertLink")
    }

    private var targetField: some View {
        let value = Binding<String>(
            get: { picking ? search : fields.destination },
            set: { text in
                failed = false
                if picking {
                    search = text
                } else if mode == .web {
                    url = text
                } else {
                    note = text
                    selected = nil
                }
            }
        )
        return field(tr(mode == .note ? "mobile.native.noteTargetHint" : "mobile.native.linkTarget"),
                     value: value, focus: .destination)
            .keyboardType(mode == .note ? .default : .URL)
            .accessibilityIdentifier("note.link.target")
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
                    if field == .label {
                        focus = .destination
                    } else if picking {
                        focus = nil
                    } else {
                        save()
                    }
                }
        }
    }

    private var suggestions: some View {
        let query = picking ? search : (selected?.path ?? reference.path)
        let choices = session.candidates(query, in: model.library)
        return Section(tr("mobile.native.chooseNote")) {
            if choices.isEmpty {
                Label(tr("noteList.noResults"), phosphor: "magnifying-glass").foregroundStyle(.secondary)
            }
            ForEach(choices) { candidate in
                Button { choose(candidate) } label: {
                    HStack(spacing: 12) {
                        NoteIcon(value: candidate.noteIcon, fallbackType: candidate.type)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(verbatim: candidate.title).foregroundStyle(.primary)
                            Text(verbatim: candidate.path).font(.footnote).foregroundStyle(.secondary)
                        }
                        Spacer()
                        if selected?.path == candidate.path {
                            Image(phosphor: "check").foregroundStyle(Color.accentColor)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("note.link.choice." + candidate.path)
                .accessibilityAddTraits(selected?.path == candidate.path ? .isSelected : [])
            }
        }
    }

    private func choose(_ candidate: Note) {
        let fragment = session.draft.noteSuffix(current: reference, in: model.library)
        guard let target = MarkdownNoteTarget(path: candidate.path, source: session.sourcePath, wiki: wiki,
                                              suffix: fragment, in: model.referenceLinks) else {
            failed = true
            return
        }
        selected = target
        note = target.destination
        choosing = false
        failed = false
        focus = nil
    }

    @ToolbarContentBuilder private var actions: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel")) { dismiss() }
                .keyboardShortcut(.cancelAction)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(tr("common.save"), action: save)
                .keyboardShortcut(.defaultAction)
                .disabled(!canSave)
                .accessibilityIdentifier("note.link.save")
        }
    }

    private func save() {
        guard canSave else { return }
        guard session.save(fields, model: model) else { failed = true; return }
        dismiss()
    }
}
