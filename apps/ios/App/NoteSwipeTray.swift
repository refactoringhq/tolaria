import SwiftUI

enum SwipeChoice: Equatable {
    case favorite, unfavorite, delete, organize, archive, restore

    var title: String {
        switch self {
        case .favorite: "command.note.addFavorite"
        case .unfavorite: "command.note.removeFavorite"
        case .delete: "command.note.deleteNote"
        case .organize: "command.note.markOrganized"
        case .archive: "command.note.archiveNote"
        case .restore: "command.note.unarchiveNote"
        }
    }

    var caption: String {
        switch self {
        case .favorite: "mobile.swipe.favorite"
        case .unfavorite: "mobile.swipe.unfavorite"
        case .delete: "mobile.swipe.delete"
        case .organize: "mobile.swipe.organize"
        case .archive: "noteList.title.archive"
        case .restore: "editor.banner.unarchive"
        }
    }

    var symbol: String {
        switch self {
        case .favorite, .unfavorite: "star"
        case .delete: "trash"
        case .organize: "check"
        case .archive: "archive"
        case .restore: "arrow-u-up-left"
        }
    }

    var tint: Color {
        switch self {
        case .favorite, .unfavorite: Color(red: 0.65, green: 0.36, blue: 0.01)
        case .delete: Color(red: 0.79, green: 0.14, blue: 0.22)
        case .organize: Color(red: 0.12, green: 0.46, blue: 0.35)
        case .archive, .restore: .indigo
        }
    }
}

struct NoteSwipeTray: View {
    @Environment(\.dynamicTypeSize) private var size
    let favorite: SwipeChoice
    let primary: SwipeChoice
    let single: Bool
    let perform: (SwipeChoice) -> Void

    var body: some View {
        HStack(spacing: 0) {
            if !single {
                control(favorite)
                control(.delete)
            }
            control(primary)
        }
        .foregroundStyle(.white)
        .buttonStyle(.plain)
        .motionProbe(.swipe)
    }

    private func control(_ choice: SwipeChoice) -> some View {
        Button {
            perform(choice)
        } label: {
            ViewThatFits(in: .vertical) {
                if !size.isAccessibilitySize && !single {
                    VStack(spacing: 4) {
                        PhosphorMark(choice.symbol, size: 22)
                        Text(tr(choice.caption))
                            .font(.caption.weight(.medium))
                            .multilineTextAlignment(.center)
                            .lineLimit(2)
                            .minimumScaleFactor(0.8)
                    }
                    .padding(4)
                }
                PhosphorMark(choice.symbol, size: single ? 31 : 22)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(choice.tint)
            .contentShape(Rectangle())
        }
        .accessibilityLabel(tr(choice.title))
    }
}
