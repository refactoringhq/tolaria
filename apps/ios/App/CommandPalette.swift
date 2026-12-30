import SwiftUI

struct CommandPalette: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    var compact = false
    @State private var search = ""
    @State private var searchPresented = true
    @State private var cursor: Int?
    @State private var deletion: FolderDeletion?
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
                if commands.isEmpty {
                    TolariaEmptyState(tr("noteList.noResults"), phosphor: "magnifying-glass",
                                      description: Text(verbatim: search))
                }
            }
            .onChange(of: search) { cursor = nil }
            .onChange(of: cursor) { _, value in
                if let value { reader.scrollTo(value) }
            }
        }
        .searchable(text: $search, isPresented: $searchPresented, placement: .navigationBarDrawer(displayMode: .always))
        .autocorrectionDisabled()
        .textInputAutocapitalization(.never)
        .onSubmit(of: .search) {
            let current = matching(catalog)
            guard current.indices.contains(cursor ?? 0) else { return }
            run(current[cursor ?? 0])
        }
        .resultKeys(selection: $cursor, count: commands.count, searchPresented: searchPresented,
                    enabled: customizing == nil && deletion == nil) {
            if local == nil { model.presented = nil } else { dismiss() }
        }
        .navigationTitle(tr("menu.view.commandPalette"))
        .defersVaultChange(while: customizing != nil || deletion != nil)
        .alert(Text(verbatim: deletion?.path ?? ""), isPresented: confirmingDeletion, presenting: deletion) { request in
            Button(tr("sidebar.action.deleteFolder"), role: .destructive) {
                model.pendingCommand = { request.submit(in: model) }
                model.presented = nil
            }
            Button(tr("common.cancel"), role: .cancel) {}
        } message: { _ in
            Text(tr("mobile.native.deleteFolder"))
        }
        .sheet(item: $customizing, onDismiss: { model.presented = nil }, content: { target in
            switch target {
            case .inbox, .all: PrimaryListSettings(scope: target.id)
            case .type(let section): TypeEditor(draft: section.draft)
            case .view(let view): SavedViewEditor(view: view)
            }
        })
    }

    private var confirmingDeletion: Binding<Bool> {
        Binding(get: { deletion != nil }, set: { if !$0 { deletion = nil } })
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
                Image(phosphor: command.icon).frame(width: 24).foregroundStyle(.tint)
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
        case .deleteFolder(let path):
            deletion = FolderDeletion(path, in: model)
        case .columns(let target):
            searchPresented = false
            customizing = target
        case .run(let handler):
            if let selected { selected(handler); return }
            model.pendingCommand = handler
            model.presented = nil
        }
    }
}

extension View {
    func resultKeys(selection: Binding<Int?>, count: Int, searchPresented: Bool, enabled: Bool = true,
                    cancel: @escaping () -> Void) -> some View {
        background {
            if enabled && searchPresented {
                ResultKeys(selection: selection, count: count, cancel: cancel)
                    .frame(width: 0, height: 0)
                    .clipped()
                    .accessibilityHidden(true)
                    .allowsHitTesting(false)
            }
        }
        // UIKit can consume Escape in the search bar before it reaches a key command.
        // Track the search session so keyboard focus can change freely. Columns opens its own sheet.
        .onChange(of: searchPresented) { _, active in
            if !active && enabled { cancel() }
        }
    }
}

private struct ResultKeys: View {
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.accessibilitySwitchControlEnabled) private var switchControl
    @Binding var selection: Int?
    let count: Int
    let cancel: () -> Void

    var body: some View {
        if !voiceOver && !switchControl {
            SearchFieldCommands(selection: $selection, count: count, cancel: cancel)
        }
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
        let session = editor?.id
        let returnFocus = editor?.tools.editingBeforePalette == true ? session : nil
        listRequests.visitPane(stage) { workspace in
            guard workspace.active?.id == vault else { return }
            // The same live draft can receive its automatic filename while
            // this shortcut waits for the workspace write to finish.
            let sameEditor = session != nil && session == workspace.editor?.id
            if stage == .editor, !sameEditor, path != workspace.selected?.path { return }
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
