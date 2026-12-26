import SwiftUI

struct CommandPalette: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    var compact = false
    @State private var search = ""
    @State private var focus = true
    @State private var cursor: Int?
    @State private var customizing: PaletteColumns?
    var local: [PaletteCommand]?
    var selected: ((@escaping () -> Void) -> Void)?

    var body: some View {
        let catalog = PaletteCatalog(model: model, compact: compact)
        let commands = matching(catalog)
        ScrollViewReader { reader in
            List {
                ForEach(commands.indices, id: \.self) { index in
                    row(commands[index], selected: (cursor ?? 0) == index).id(index)
                }
            }
            .listStyle(.plain)
            .overlay {
                if commands.isEmpty { ContentUnavailableView.search(text: search) }
            }
            .onChange(of: search) { cursor = nil }
            .onChange(of: cursor) { _, value in
                if let value { reader.scrollTo(value) }
            }
        }
        .searchable(text: $search, isPresented: $focus, placement: .navigationBarDrawer(displayMode: .always))
        .autocorrectionDisabled()
        .textInputAutocapitalization(.never)
        .onSubmit(of: .search) {
            let current = matching(catalog)
            guard current.indices.contains(cursor ?? 0) else { return }
            run(current[cursor ?? 0])
        }
        .resultKeys(selection: $cursor, count: commands.count, focused: focus, enabled: customizing == nil) {
            if local == nil { model.presented = nil } else { dismiss() }
        }
        .navigationTitle(tr("menu.view.commandPalette"))
        .defersVaultChange(while: customizing != nil)
        .sheet(item: $customizing, onDismiss: { model.presented = nil }, content: { target in
            switch target {
            case .inbox, .all: PrimaryListSettings(scope: target.id)
            case .type(let section): TypeEditor(draft: section.draft)
            case .view(let view): SavedViewEditor(view: view)
            }
        })
    }

    private func matching(_ catalog: PaletteCatalog) -> [PaletteCommand] {
        guard let local else { return catalog.matching(search) }
        return PaletteEntry.ranked(local.map(\.entry), for: search).map { local[$0] }
    }

    private func row(_ command: PaletteCommand, selected: Bool) -> some View {
        Button {
            run(command)
        } label: {
            HStack(spacing: 12) {
                Image(systemName: command.icon).frame(width: 24).foregroundStyle(.tint)
                Text(command.title)
                Spacer()
                Text(command.group).font(.caption).foregroundStyle(.secondary)
            }
            .contentShape(Rectangle())
            .frame(minHeight: 34)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
        .listRowBackground(selected ? Color.accentColor.opacity(0.13) : Color.clear)
    }

    private func run(_ command: PaletteCommand) {
        switch command.action {
        case .columns(let target):
            focus = false
            customizing = target
        case .run(let handler):
            if let selected { selected(handler); return }
            model.pendingCommand = handler
            model.presented = nil
        }
    }
}

extension View {
    func resultKeys(selection: Binding<Int?>, count: Int, focused: Bool, enabled: Bool = true,
                    cancel: @escaping () -> Void) -> some View {
        background {
            if enabled {
                ResultKeys(selection: selection, count: count, focused: focused, cancel: cancel)
                    .frame(width: 0, height: 0)
                    .clipped()
                    .accessibilityHidden(true)
                    .allowsHitTesting(false)
            }
        }
    }
}

private struct ResultKeys: View {
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.accessibilitySwitchControlEnabled) private var switchControl
    @Binding var selection: Int?
    let count: Int
    let focused: Bool
    let cancel: () -> Void

    var body: some View {
        if !voiceOver && !switchControl {
            if focused {
                SearchFieldCommands(selection: $selection, count: count, cancel: cancel)
            } else {
                ResultKey(key: .upArrow, delta: -1, count: count, selection: $selection)
                ResultKey(key: .downArrow, delta: 1, count: count, selection: $selection)
            }
        }
    }
}

private struct ResultKey: View {
    let key: KeyEquivalent
    let delta: Int
    let count: Int
    @Binding var selection: Int?

    var body: some View {
        Button("") {
            selection = PaletteEntry.step(selection, by: delta, count: count)
        }
        .keyboardShortcut(key, modifiers: [])
    }
}

extension Workspace {
    func runPendingCommand() {
        let tools = editor?.tools
        defer { tools?.editingBeforePalette = false }
        let action = pendingCommand
        pendingCommand = nil
        action?()
    }

    func visibleEditor(compact: Bool) -> EditorSession? {
        compact && pages.last != .editor ? nil : editor
    }

    func chooseLayout(_ stage: TabletLayout.Stage, compact: Bool) {
        if compact { return choosePane(stage) }
        withAnimation(UIAccessibility.isReduceMotionEnabled ? nil : .smooth(duration: 0.22)) {
            editor?.inspector = false
            columns = stage.visibility
        }
    }

    private var canResumeEditor: Bool {
        editor != nil && readRequest == nil && !listRequests.hasPendingDestination
    }

    private func choosePane(_ stage: TabletLayout.Stage) {
        if stage == .editor {
            guard canResumeEditor else { return }
        } else {
            cancelNoteSelection()
        }
        if busy { return queuePane(stage) }
        switch stage {
        case .editor: withAnimation { pages = [.list, .editor] }
        case .notes: hideEditor(showing: [.list])
        case .library: hideEditor(showing: [])
        }
    }

    private func queuePane(_ stage: TabletLayout.Stage) {
        let vault = active?.id
        let path = selected?.path
        let returnFocus = editor?.tools.editingBeforePalette == true ? editor?.id : nil
        listRequests.visitPane(stage) { workspace in
            guard workspace.active?.id == vault else { return }
            if stage == .editor && path != workspace.selected?.path { return }
            let tools = workspace.editor?.tools
            tools?.editingBeforePalette = returnFocus != nil && workspace.editor?.id == returnFocus
            defer { tools?.editingBeforePalette = false }
            workspace.choosePane(stage)
        }
    }

    private func hideEditor(showing target: [PhonePage]) {
        guard pages != target else { return }
        guard let session = editor else {
            withAnimation { pages = target }
            return
        }
        guard session.finishComposition() else { return }
        let position = EditorPanePosition(session.tools)
        perform { [self] in
            // A second shortcut can reverse the switch during a slow save.
            if listRequests.returningToEditor, pages.last == .editor {
                session.focused = position?.focused == true
                return
            }
            try await prepareForPane(target, position: position, session: session)
            withAnimation { pages = target }
        }
    }

    private func prepareForPane(
        _ target: [PhonePage], position: EditorPanePosition?, session: EditorSession
    ) async throws {
        if target.last == .list && session.pristine {
            try await discardPristine()
            history.replaceCurrent(with: Location(scope: scope, path: nil, archived: showArchived))
            return
        }
        if let position { session.tools.panePosition = position }
        session.focused = false
        session.inspector = false
    }
}
