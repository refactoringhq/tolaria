import SwiftUI

struct EditorMetadata: View {
    @Environment(\.dynamicTypeSize) private var textSize
    let note: Note
    let inToolbar: Bool

    private var summary: String {
        [note.type, note.status].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private var details: String {
        let time = note.modified.formatted(date: .omitted, time: .shortened)
        return summary.isEmpty ? time : summary + " · " + time
    }

    var body: some View {
        if inToolbar {
            HStack(spacing: 6) {
                Text(verbatim: details)
                favoriteMark
            }
        } else if textSize.isAccessibilitySize {
            wrapped
        } else {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) {
                    Text(verbatim: details)
                    favoriteMark
                }
                .fixedSize()
                wrapped
            }
            .font(.custom("InterVariable-TextMedium", size: 14, relativeTo: .subheadline))
        }
    }

    private var wrapped: some View {
        VStack(alignment: .leading, spacing: 2) {
            if !summary.isEmpty {
                Text(verbatim: summary)
                    .lineLimit(2).multilineTextAlignment(.leading)
            }
            HStack(spacing: 6) {
                Text(note.modified, style: .time).font(.footnote)
                favoriteMark
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder private var favoriteMark: some View {
        if note.favorite {
            PhosphorMark("star", size: 13, filled: true)
                .foregroundStyle(.orange)
                .accessibilityHidden(false)
                .accessibilityLabel(tr("sidebar.group.favorites"))
        }
    }

}
