import SwiftUI

struct EditorMetadata: View {
    @Environment(\.dynamicTypeSize) private var textSize
    let note: Note
    let inToolbar: Bool

    private var summary: String {
        [note.type, note.status].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    var body: some View {
        if inToolbar {
            HStack(spacing: 6) {
                Text(verbatim: summary + " · " + note.modified.formatted(date: .omitted, time: .shortened))
                favoriteMark
            }
        } else if textSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: summary)
                    .lineLimit(2).multilineTextAlignment(.leading)
                HStack(spacing: 6) {
                    Text(note.modified, style: .time).font(.footnote)
                    favoriteMark
                }
            }
            .fixedSize(horizontal: false, vertical: true)
        } else {
            Text(note.type)
            if !note.status.isEmpty {
                separator
                Text(note.status)
            }
            separator
            Text(note.modified, style: .time)
            favoriteMark
        }
    }

    @ViewBuilder private var favoriteMark: some View {
        if note.favorite {
            PhosphorMark("star", size: 13, filled: true)
                .foregroundStyle(.orange)
                .accessibilityHidden(false)
                .accessibilityLabel(tr("sidebar.group.favorites"))
        }
    }

    private var separator: some View {
        Text(verbatim: "·").accessibilityHidden(true)
    }
}
