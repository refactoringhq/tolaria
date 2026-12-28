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

    var symbol: String {
        switch self {
        case .favorite, .unfavorite: "star"
        case .delete: "trash"
        case .organize: "check"
        case .archive: "archive"
        case .restore: "arrow-u-up-left"
        }
    }

    // Match the mobile theme's primary and textInverse roles for the star.
    private static let favoriteColor = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 126 / 255, green: 169 / 255, blue: 1, alpha: 1)
            : UIColor(red: 21 / 255, green: 93 / 255, blue: 1, alpha: 1)
    })

    var iconColor: Color {
        guard self == .favorite || self == .unfavorite else { return .white }
        return Color(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(red: 25 / 255, green: 23 / 255, blue: 19 / 255, alpha: 1)
                : .white
        })
    }

    var tint: Color {
        switch self {
        case .favorite, .unfavorite: Self.favoriteColor
        case .delete: Color(red: 0.79, green: 0.14, blue: 0.22)
        case .organize: Color(red: 0.12, green: 0.46, blue: 0.35)
        case .archive, .restore: .indigo
        }
    }
}

struct NoteSwipeTray: View {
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
        .buttonStyle(.plain)
        .motionProbe(.swipe)
    }

    private func control(_ choice: SwipeChoice) -> some View {
        Button {
            perform(choice)
        } label: {
            PhosphorMark(choice.symbol, size: single ? 31 : 24, filled: choice == .unfavorite)
                .foregroundStyle(choice.iconColor)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(choice.tint)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(tr(choice.title))
    }
}
