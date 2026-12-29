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

/// Both surfaces use the same read-only destinations. A cached row never exposes a file action.
struct StartupNavigation: View {
    let session: StartupSession
    let sidebar: Bool

    var body: some View {
        Section(session.label) {
            choice(.inbox, "tray", "inbox")
            choice(.all, "files", "all")
            choice(.archive, "archive-box", "archive")
        }
        if let navigation = session.preview.navigation {
            if !navigation.types.isEmpty {
                group("types", icon: "shapes") {
                    ForEach(navigation.types, id: \.name) { type in
                        let icon = type.symbol ?? TypeBadge.fallback(for: type.name)
                        choice(.type(type.name), icon, "type." + type.name, title: type.label)
                    }
                }
            }
            if !navigation.folders.isEmpty {
                group("folders", icon: "folder") {
                    ForEach(navigation.folders, id: \.self) { path in
                        choice(.folder(path), "folder", "folder." + path, title: sidebar ? nil : path)
                            .padding(.leading, sidebar ? indentation(path) : 0)
                    }
                }
            }
        }
    }

    private func indentation(_ path: String) -> CGFloat {
        CGFloat(path.split(separator: "/").dropFirst().count) * 12
    }

    @ViewBuilder private func group<Content: View>(
        _ key: String, icon: String, @ViewBuilder content: () -> Content
    ) -> some View {
        let title = sidebarHeading("sidebar.group." + key)
        if sidebar {
            Section(title, content: content)
        } else {
            Menu(title, phosphor: icon, content: content)
                .accessibilityIdentifier("startup." + key)
        }
    }

    private func choice(_ destination: CollectionScope, _ icon: String, _ id: String,
                        title: String? = nil) -> some View {
        let current = destination == session.preview.scope
        return Button(title ?? destination.title, phosphor: current ? "check" : icon) {
            session.choose(destination)
        }
        .accessibilityIdentifier("startup." + id)
        .accessibilityAddTraits(current ? .isSelected : [])
    }
}
