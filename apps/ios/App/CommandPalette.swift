import SwiftUI

enum PrimaryListTarget: String, CaseIterable, Identifiable {
    case inbox
    case all

    var id: String { rawValue }
    var scope: CollectionScope { self == .inbox ? .inbox : .all }
    var title: String {
        self == .inbox ? "noteList.properties.customizeInboxColumns" : "noteList.properties.customizeAllColumns"
    }
}

struct CommandPalette: View {
    @Environment(Workspace.self) private var model
    @Environment(\.horizontalSizeClass) private var width
    @State private var search = ""
    @State private var focus = true
    @State private var cursor: Int?
    @State private var customizing: PrimaryListTarget?
    var local: [PaletteCommand]?
    var selected: ((@escaping () -> Void) -> Void)?

    var body: some View {
        let compact = UIDevice.current.userInterfaceIdiom == .phone || width == .compact
        let catalog = PaletteCatalog(model: model, compact: compact)
        let commands = matching(catalog)
        ScrollViewReader { reader in
            List {
                ForEach(commands.indices, id: \.self) { index in
                    row(commands[index], selected: cursor == index).id(index)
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
        .onSubmit(of: .search) {
            let current = matching(catalog)
            guard current.indices.contains(cursor ?? 0) else { return }
            run(current[cursor ?? 0])
        }
        .resultKeys(selection: $cursor, count: commands.count)
        .navigationTitle(tr("menu.view.commandPalette"))
        .sheet(item: $customizing, onDismiss: { model.presented = nil }, content: { target in
            PrimaryListSettings(scope: target.scope)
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
    func resultKeys(selection: Binding<Int?>, count: Int) -> some View {
        background {
            HStack {
                ResultKey(key: .upArrow, delta: -1, count: count, selection: selection)
                ResultKey(key: .downArrow, delta: 1, count: count, selection: selection)
            }
            .frame(width: 0, height: 0)
            .clipped()
            .accessibilityHidden(true)
            .allowsHitTesting(false)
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
        let action = pendingCommand
        pendingCommand = nil
        action?()
    }

    func chooseLayout(_ stage: TabletLayout.Stage, compact: Bool) {
        if compact {
            switch stage {
            case .editor:
                if editor != nil { pages = [.list, .editor] }
            case .notes: pages = [.list]
            case .library: pages = []
            }
        } else {
            withAnimation(UIAccessibility.isReduceMotionEnabled ? nil : .smooth(duration: 0.22)) {
                editor?.inspector = false
                columns = stage.visibility
            }
        }
    }
}
