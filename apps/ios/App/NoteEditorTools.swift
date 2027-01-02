import SwiftUI
import UIKit

@MainActor
final class NoteEditorTools: ObservableObject {
    enum FindField { case query, replacement }
    let callout = CalloutSelection()
    var findField = FindField.query
    @Published private(set) var findRequest = 0
    @Published var searching = false
    @Published var replacing = false
    @Published var outlineSheet = false
    @Published var outlinePopover = false
    @Published var showingExamples = false
    var showingOutline: Bool { outlineSheet || outlinePopover }
    @Published var blockSession: MarkdownBlockSession?
    @Published var linkSession: MarkdownLinkSession?
    @Published var headingRequest: HeadingRequest?
    @Published var query = "" {
        didSet { if !query.utf8.elementsEqual(oldValue.utf8) { search() } }
    }
    @Published var replacement = ""
    @Published var matchCase = false { didSet { search() } }
    @Published var regex = false { didSet { search() } }
    @Published private(set) var result = NoteTextSearch("", query: "")
    @Published private(set) var current = 0

    weak var session: EditorSession?
    weak var editor: NoteTextView.Coordinator?
    var importedCaret: NSRange?
    var panePosition: EditorPanePosition?
    var editingBeforePalette = false

    func resumePane(_ owner: NoteTextView) -> EditorPanePosition? {
        defer { panePosition = nil }
        guard importedCaret == nil, let panePosition, panePosition.matches(owner) else { return nil }
        return panePosition
    }

    private var resumeFocus = false
    private var input: MarkdownTextInput? { editor?.input }
    private weak var jumpFocus: BlockJumpFocus?

    private var searchedSource = false
    private var currentMode: Bool {
        searchedSource == editor?.sourceMode && searchedSource == session?.raw
    }

    var editingForm: Bool { blockSession != nil || linkSession != nil || showingExamples }

    var canReplace: Bool { currentMode && input?.isEditable == true && !result.ranges.isEmpty }

    // Headerless Markdown can have identical bytes in both modes. Its
    // visible matches still change when markup becomes hidden.
    func refreshSearch() {
        guard searching, let input else { return }
        if !currentMode || !result.matchesDocument(input.text) {
            search()
        } else {
            editor?.paintMatches(result.ranges, current: current)
        }
    }

    var countLabel: String {
        switch result.problem {
        case .invalid: return tr("editor.find.invalidRegex")
        case .emptyMatch: return tr("editor.find.regexMustMatchText")
        case nil: break
        }
        if query.isEmpty { return "" }
        if result.ranges.isEmpty { return tr("editor.find.noMatches") }
        return tr("editor.find.matchCount")
            .replacingOccurrences(of: "{current}", with: String(current + 1))
            .replacingOccurrences(of: "{total}", with: String(result.ranges.count))
    }

    func find(replace: Bool = false) {
        guard let input else { return }
        session?.reading = false
        if !searching { resumeFocus = input.isFirstResponder }
        // A new Find command targets the query even when the bar is already open.
        findField = .query
        findRequest += 1
        replacing = replace
        searching = true
        search()
    }

    func close() {
        searching = false
        editor?.highlight([], current: 0)
        if resumeFocus { input?.becomeFirstResponder() }
    }

    func outline(anchored: Bool = false) {
        guard let input, input.markedTextRange == nil, !showingOutline else { return }
        session?.reading = false
        if anchored { outlinePopover = true } else { outlineSheet = true }
    }

    func closeOutline() {
        outlineSheet = false
        outlinePopover = false
    }

    func loadOutline() async -> NoteOutline? {
        guard let input, let raw = editor?.sourceMode, raw == session?.raw else { return nil }
        let text = input.text ?? ""
        let title = session?.currentNote().title
        let work = Task.detached(priority: .userInitiated) {
            NoteOutline(text, title: title, raw: raw)
        }
        return await withTaskCancellationHandler {
            await work.value
        } onCancel: { work.cancel() }
    }

    func jump(to item: NoteOutline.Item, in outline: NoteOutline) -> Bool {
        guard let input, input.markedTextRange == nil, editor?.sourceMode == outline.raw,
              session?.raw == outline.raw, let offset = outline.location(of: item, in: input.text)
        else { return false }
        closeOutline()
        jumpFocus?.removeFromSuperview()
        let target = NSRange(location: offset, length: 0)
        input.sections.reveal(target, in: input)
        input.selectedRange = target
        if searching { refreshSearch() }
        let next = outline.blocks.first { $0.id > offset }?.id ?? input.textStorage.length
        let span = BlockJumpViewport.span(from: offset, until: next, in: input.textStorage.mutableString)
        let focus = BlockJumpFocus(span: span, input: input)
        jumpFocus = focus
        focus.show(in: input)
        return true
    }

    func navigate(_ direction: Int) {
        guard currentMode, let input, result.matchesDocument(input.text) else { search(); return }
        current = result.moving(from: current, by: direction)
        editor?.highlight(result.ranges, current: current)
    }

    func replace(all: Bool) {
        guard canReplace, let input, input.markedTextRange == nil else { return }
        let offset = all ? nil : current
        guard let edit = result.replacement(in: input.text, at: offset, value: replacement) else {
            search()
            return
        }
        editor?.apply(edit, focus: false)
        search(index: all ? 0 : current)
    }

    func search(index: Int = 0) {
        guard searching, let input, let raw = editor?.sourceMode, raw == session?.raw else { return }
        searchedSource = raw
        result = NoteTextSearch(input.text, query: query, regex: regex, matchCase: matchCase, rich: !raw)
        current = result.ranges.indices.contains(index) ? index : 0
        editor?.highlight(result.ranges, current: current)
    }
}

extension NoteTextView.Coordinator {
    func highlight(_ matches: [NSRange], current: Int) {
        guard let input, input.markedTextRange == nil else { return }
        input.formulas.match = matches.indices.contains(current) ? matches[current] : nil
        style.rebuild(input, source: sourceMode)
        paintMatches(matches, current: current)
        if matches.indices.contains(current) {
            input.sections.reveal(matches[current], in: input)
            input.scrollRangeToVisible(matches[current])
        }
    }

    func paintMatches(_ matches: [NSRange], current: Int) {
        guard let input, input.markedTextRange == nil else { return }
        let storage = input.textStorage
        storage.beginEditing()
        for (index, range) in matches.enumerated() where NSMaxRange(range) <= storage.length {
            let color = index == current ? UIColor.systemOrange : UIColor.systemYellow
            storage.addAttribute(.backgroundColor, value: color.withAlphaComponent(0.55), range: range)
        }
        storage.endEditing()
    }
}

extension View {
    func noteEditorTools(_ tools: NoteEditorTools) -> some View {
        modifier(NoteEditorPanels(tools: tools))
    }
}

private struct NoteEditorPanels: ViewModifier {
    @Environment(Workspace.self) private var model
    @ObservedObject var tools: NoteEditorTools

    func body(content: Content) -> some View {
        content
            .safeAreaInset(edge: .top, spacing: 0) {
                if tools.searching { NoteFindBar(tools: tools) }
            }
            .defersVaultChange(while: tools.editingForm)
            .task(id: tools.headingRequest?.id) { await tools.followHeading(in: model) }
            .sheet(item: $tools.blockSession, onDismiss: model.processIncomingLink) { session in
                MarkdownBlockSheet(session: session).workspaceSheet()
            }
            .sheet(item: $tools.linkSession, onDismiss: model.processIncomingLink) { session in
                MarkdownLinkForm(session: session).workspaceSheet()
            }
            .sheet(isPresented: $tools.outlineSheet) {
                NoteBlockNavigator(tools: tools)
            }
            .sheet(isPresented: $tools.showingExamples, onDismiss: tools.resumeAfterExamples) {
                NavigationStack {
                    EditorExamples().toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button(tr("common.done")) { tools.showingExamples = false }
                        }
                    }
                }
                .workspaceSheet()
            }
    }
}

private struct NoteFindBar: View {
    @ObservedObject var tools: NoteEditorTools
    @FocusState private var active: NoteEditorTools.FindField?
    @ScaledMetric(relativeTo: .body) private var inlineWidth: CGFloat = 300
    @State private var stacked = false

    var body: some View {
        VStack(spacing: 3) {
            HStack(spacing: 0) {
                options
                TextField(tr("editor.find.findPlaceholder"), text: $tools.query)
                    .focused($active, equals: .query)
                    .accessibilityIdentifier("note.find.query")
                    .submitLabel(.search)
                    .onSubmit { tools.navigate(1) }
                if tools.result.problem == nil, !tools.result.ranges.isEmpty {
                    Text(tools.countLabel).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                }
                control("editor.find.previousMatch", "chevron.up") { tools.navigate(-1) }
                    .disabled(tools.result.ranges.isEmpty)
                control("editor.find.nextMatch", "chevron.down") { tools.navigate(1) }
                    .disabled(tools.result.ranges.isEmpty)
                control("editor.find.close", "xmark.circle.fill") { tools.close() }
                    .keyboardShortcut(.cancelAction)
            }
            if tools.result.problem != nil || (!tools.query.isEmpty && tools.result.ranges.isEmpty) {
                Text(tools.countLabel).font(.footnote).foregroundStyle(.secondary)
            }
            if tools.replacing { replacement }
        }
        .textInputAutocapitalization(.never)
        .autocorrectionDisabled()
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(.regularMaterial)
        .onGeometryChange(for: Bool.self) { $0.size.width < inlineWidth } action: { stacked = $0 }
        .onAppear { active = tools.replacing ? tools.findField : .query }
        .onChange(of: tools.findRequest) { active = .query }
        .onChange(of: tools.replacing) { if !tools.replacing { active = .query } }
        .onChange(of: active) { if let active { tools.findField = active } }
    }

    private var options: some View {
        Menu {
            Toggle(tr("editor.find.matchCase"), isOn: $tools.matchCase)
            Toggle(tr("editor.find.regex"), isOn: $tools.regex)
            Toggle(tr("editor.find.showReplace"), isOn: $tools.replacing)
        } label: {
            Image(phosphor: "magnifying-glass").frame(width: 44, height: 44)
        }
        .accessibilityLabel(tr("editor.find.findLabel"))
    }

    private var replacement: some View {
        let layout = stacked
            ? AnyLayout(VStackLayout(alignment: .trailing, spacing: 6))
            : AnyLayout(HStackLayout(spacing: 8))
        return layout {
            TextField(tr("editor.find.replacePlaceholder"), text: $tools.replacement)
                .focused($active, equals: .replacement)
                .textFieldStyle(.roundedBorder)
                .accessibilityIdentifier("note.find.replacement")
            HStack(spacing: 8) {
                Button(tr("editor.find.replace")) { tools.replace(all: false) }
                Button(tr("editor.find.replaceAll")) { tools.replace(all: true) }
            }
            .buttonStyle(.bordered)
            .disabled(!tools.canReplace)
        }
        .padding(.horizontal, 8)
    }

    private func control(_ key: String, _ symbol: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(phosphor: symbol).frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .accessibilityLabel(tr(key))
    }
}
