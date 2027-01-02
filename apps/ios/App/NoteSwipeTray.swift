import SwiftUI

extension SwipeChoice {
    var title: String {
        switch self {
        case .favorite: "command.note.addFavorite"
        case .unfavorite: "command.note.removeFavorite"
        case .delete: "mobile.native.moveToTrash"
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

struct TabletNoteSwipeTray: View {
    let primary: SwipeChoice
    let organized: Bool
    let single: Bool
    let perform: (SwipeChoice) -> Void
    let file: () -> Void
    private var leading: Bool { primary == .favorite || primary == .unfavorite }

    var body: some View {
        HStack(spacing: 3) {
            if leading {
                leadingActions
            } else {
                trailingActions
            }
        }
        .buttonStyle(.plain)
        .padding(leading ? .leading : .trailing, 7)
        .padding(.vertical, 3)
        .motionProbe(.swipe)
    }

    @ViewBuilder private var leadingActions: some View {
        control("star", label: primary == .favorite ? "mobile.swipe.favorite" : "mobile.swipe.unfavorite",
                fullTitle: primary.title, tint: Color(red: 178 / 255, green: 113 / 255, blue: 2 / 255)) {
            perform(primary)
        }
        .accessibilityIdentifier("swipe.favorite")
        if !single {
            control("tray", label: organized ? "sidebar.nav.inbox" : "menu.file",
                    fullTitle: organized ? "command.note.markUnorganized" : "command.note.markOrganized",
                    tint: Color(red: 0, green: 134 / 255, blue: 97 / 255), action: file)
                .accessibilityIdentifier("swipe.file")
        }
    }

    @ViewBuilder private var trailingActions: some View {
        if !single {
            control("trash", label: "mobile.swipe.delete", fullTitle: SwipeChoice.delete.title,
                    tint: Color(red: 212 / 255, green: 54 / 255, blue: 68 / 255)) {
                perform(.delete)
            }
        }
        control("archive", label: primary == .restore ? "noteList.changes.restore" : "sidebar.nav.archive",
                fullTitle: primary.title, tint: Color(red: 21 / 255, green: 93 / 255, blue: 1)) {
            perform(primary)
        }
    }

    private func control(
        _ icon: String, label: String, fullTitle: String, tint: Color, action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            VStack(spacing: 5) {
                PhosphorMark(icon, size: single ? 28 : 20, filled: icon == "star" && primary == .unfavorite)
                Text(tr(label)).font(.caption2.weight(.semibold))
                    .lineLimit(1).minimumScaleFactor(0.8)
            }
            .padding(.horizontal, 2)
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(tint, in: RoundedRectangle(cornerRadius: 12))
            .contentShape(Rectangle())
        }
        .accessibilityLabel(tr(fullTitle))
    }
}
