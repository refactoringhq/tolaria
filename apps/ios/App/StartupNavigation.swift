import SwiftUI

struct CollectionArchiveFilter: View {
    let counts: ScopeCounts
    @Binding var archived: Bool

    var body: some View {
        Picker("", selection: $archived) {
            Text(tr("noteList.filter.open") + " (" + counts.open.formatted() + ")").tag(false)
            Text(tr("noteList.filter.archived") + " (" + counts.archived.formatted() + ")").tag(true)
        }
        .pickerStyle(.segmented)
        .listRowSeparator(.hidden)
    }
}

/// The menu and sidebar use the same read-only destinations.
private struct StartupChoice: Identifiable {
    let scope: CollectionScope
    let icon: String
    let id: String
    let title: String

    init(_ scope: CollectionScope, _ icon: String, _ id: String, title: String? = nil) {
        self.scope = scope
        self.icon = icon
        self.id = "startup." + id
        self.title = title ?? scope.title
    }

    static var primary: [Self] {
        [Self(.inbox, "tray", "inbox"), Self(.all, "files", "all"),
         Self(.favorites, "star", "favorites"), Self(.archive, "archive-box", "archive")]
    }

    static func type(_ item: StartupPreview.Category) -> Self {
        Self(.type(item.name), item.symbol ?? TypeBadge.fallback(for: item.name),
             "type." + item.name, title: item.label)
    }

    static func folder(_ path: String) -> Self {
        Self(.folder(path), "folder", "folder." + path, title: path)
    }

    @MainActor func action(_ session: StartupSession) -> UIAction {
        let symbol = session.preview.scope == scope ? "check" : icon
        let action = UIAction(title: title, image: .phosphor(symbol)) { [weak session] _ in
            session?.choose(scope)
        }
        action.accessibilityIdentifier = id
        return action
    }
}

struct StartupNavigation: View {
    let session: StartupSession

    var body: some View {
        Section(session.label) {
            ForEach(StartupChoice.primary) { choice($0) }
        }
        if let navigation = session.preview.navigation {
            if !navigation.types.isEmpty {
                Section(sidebarHeading("sidebar.group.types")) {
                    ForEach(navigation.types, id: \.name) { choice(.type($0)) }
                }
            }
            if !navigation.folders.isEmpty {
                Section(sidebarHeading("sidebar.group.folders")) {
                    ForEach(navigation.folders, id: \.self) { path in
                        choice(.folder(path), title: CollectionScope.folder(path).title)
                            .padding(.leading, CGFloat(path.split(separator: "/").dropFirst().count) * 12)
                    }
                }
            }
        }
    }

    private func choice(_ item: StartupChoice, title: String? = nil) -> some View {
        let current = item.scope == session.preview.scope
        return Button(title ?? item.title, phosphor: current ? "check" : item.icon) {
            session.choose(item.scope)
        }
        .accessibilityIdentifier(item.id)
        .accessibilityAddTraits(current ? .isSelected : [])
    }
}

/// A system button reports menu dismissal even when the user makes no choice.
struct StartupMenu: UIViewRepresentable {
    let session: StartupSession
    let split: Bool

    func makeUIView(context: Context) -> BrowseButton {
        let button = BrowseButton(type: .system)
        button.accessibilityIdentifier = "startup.browse"
        button.showsMenuAsPrimaryAction = true
        button.session = session
        button.menu = UIMenu(children: [UIDeferredMenuElement.uncached { [weak session] complete in
            complete(session.map(Self.actions) ?? [])
        }])
        return button
    }

    func updateUIView(_ button: BrowseButton, context: Context) {
        button.setImage(.phosphor(split ? "list.bullet" : "sidebar.left"), for: .normal)
        button.accessibilityLabel = session.title
        button.isEnabled = context.environment.isEnabled
    }

    static func dismantleUIView(_ button: BrowseButton, coordinator: ()) {
        button.session?.endBrowsing(button)
    }

    private static func actions(_ session: StartupSession) -> [UIMenuElement] {
        let primary = StartupChoice.primary.map { $0.action(session) }
        var result: [UIMenuElement] = [UIMenu(title: session.label, options: .displayInline, children: primary)]
        guard let navigation = session.preview.navigation else { return result }
        if !navigation.types.isEmpty {
            result.append(group("types", icon: "shapes") {
                navigation.types.map { StartupChoice.type($0).action(session) }
            })
        }
        if !navigation.folders.isEmpty {
            result.append(group("folders", icon: "folder") {
                navigation.folders.map { StartupChoice.folder($0).action(session) }
            })
        }
        return result
    }

    private static func group(_ key: String, icon: String, actions: @escaping () -> [UIAction]) -> UIMenu {
        let items = UIDeferredMenuElement.uncached { complete in complete(actions()) }
        let menu = UIMenu(title: sidebarHeading("sidebar.group." + key), image: .phosphor(icon), children: [items])
        menu.accessibilityIdentifier = "startup." + key
        return menu
    }

    final class BrowseButton: UIButton {
        weak var session: StartupSession?

        override func contextMenuInteraction(
            _ interaction: UIContextMenuInteraction, willDisplayMenuFor configuration: UIContextMenuConfiguration,
            animator: UIContextMenuInteractionAnimating?
        ) {
            super.contextMenuInteraction(interaction, willDisplayMenuFor: configuration, animator: animator)
            session?.beginBrowsing(self)
        }

        override func contextMenuInteraction(
            _ interaction: UIContextMenuInteraction, willEndFor configuration: UIContextMenuConfiguration,
            animator: UIContextMenuInteractionAnimating?
        ) {
            super.contextMenuInteraction(interaction, willEndFor: configuration, animator: animator)
            guard let animator else { session?.endBrowsing(self); return }
            animator.addCompletion { [weak self] in
                guard let self else { return }
                session?.endBrowsing(self)
            }
        }
    }
}
