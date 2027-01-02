import SwiftUI

/// The row opens the complete collection. Its disclosure reveals up to eight reorderable shortcuts.
struct SidebarFavorites<Destination: View>: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var expanded = false
    let inSplitView: Bool
    let files: NativeFileActions
    @ViewBuilder let destination: (Bool) -> Destination

    var body: some View {
        let starred = model.favoriteRows
        if starred.isEmpty {
            destination(false)
        } else {
            HStack(spacing: 0) {
                destination(true)
                favoriteDisclosure
            }
            .buttonStyle(.plain)
            if expanded {
                let visible = Array(starred.prefix(8))
                ForEach(visible) { note in
                    Button { model.showNeighborhood(note.path, split: inSplitView) } label: {
                        favoriteLabel(note, among: visible)
                    }
                    .accessibilityIdentifier("sidebar.favorite." + note.path)
                    .contextMenu { favoriteActions(note, in: starred) }
                    .accessibilityActions { favoriteActions(note, in: starred) }
                }
                .animation(reduceMotion ? nil : .smooth(duration: 0.25), value: visible.map(\.path))
            }
        }
    }

    private var favoriteDisclosure: some View {
        Button {
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.24)) { expanded.toggle() }
        } label: {
            PhosphorMark(expanded ? "caret-down" : "caret-right", size: 15)
                .foregroundStyle(.secondary)
                .toolbarHitArea()
        }
        .padding(.trailing, -12)
        .padding(.vertical, -8)
        .accessibilityIdentifier("favorites.collapse")
        .accessibilityLabel(tr(expanded ? "sidebar.folder.collapse" : "sidebar.folder.expand")
            .replacingOccurrences(of: "{name}", with: sidebarHeading("sidebar.group.favorites")))
    }

    private func favoriteLabel(_ note: Note, among visible: [Note]) -> some View {
        let duplicate = visible.contains { $0.path != note.path && $0.title == note.title }
        return Label {
            VStack(alignment: .leading, spacing: 2) {
                Text(note.title).lineLimit(typeSize.isAccessibilitySize ? 3 : 1)
                if duplicate {
                    Text(note.path)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
            }
        } icon: {
            PhosphorMark("star", size: 18, filled: true).foregroundStyle(.orange)
        }
    }

    @ViewBuilder private func favoriteActions(_ note: Note, in starred: [Note]) -> some View {
        let visible = starred.prefix(8)
        if note.path != visible.first?.path {
            Button(tr("sidebar.action.moveFavoriteUp"), phosphor: "arrow-up") {
                model.moveFavorite(note.path, by: -1, in: starred)
            }
        }
        if note.path != visible.last?.path {
            Button(tr("sidebar.action.moveFavoriteDown"), phosphor: "arrow-down") {
                model.moveFavorite(note.path, by: 1, in: starred)
            }
        }
        Button(tr("mobile.native.showInFiles"), phosphor: "folder") {
            files.reveal((note.path as NSString).deletingLastPathComponent, in: model)
        }
        Button(tr("command.note.removeFavorite"), phosphor: "star-half") {
            model.flag(note, "_favorite", enabled: false)
        }
    }
}
