import SwiftUI

/// Soft tinted rounded-square Phosphor emblem shared across empty states,
/// onboarding, sync headers, and recovery prompts.
struct TolariaEmblem: View {
    @ScaledMetric(relativeTo: .body) private var size: CGFloat = 56
    let icon: String
    var tint: Color = .accentColor
    var filled = false

    private var clampedSize: CGFloat { min(size, 72) }

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: clampedSize * 0.32, style: .continuous)
                .fill(tint.opacity(0.13))
            PhosphorMark(icon, size: clampedSize * 0.48, filled: filled)
                .foregroundStyle(tint)
        }
        .frame(width: clampedSize, height: clampedSize)
        .accessibilityHidden(true)
    }
}

/// Elevated floating card with crisp continuous corners and subtle diffused
/// depth, used by the Welcome Tour, Floating Quick Find, and pairing cards.
struct TolariaCard<Content: View>: View {
    @Environment(\.colorScheme) private var scheme
    var cornerRadius: CGFloat = 26
    @ViewBuilder let content: () -> Content

    private var surface: Color {
        scheme == .dark ? Color(uiColor: .secondarySystemGroupedBackground) : Color(uiColor: .systemBackground)
    }

    var body: some View {
        content()
            .background(surface, in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .strokeBorder(Color(uiColor: .separator).opacity(scheme == .dark ? 0.38 : 0.24), lineWidth: 0.75)
            }
            .shadow(color: .black.opacity(scheme == .dark ? 0.36 : 0.12), radius: 24, y: 10)
    }
}

/// Calm, tactile empty and recovery state matching Tolaria's native style.
struct TolariaEmptyState<Actions: View>: View {
    let title: String
    let icon: String
    var tint: Color = .accentColor
    var filled = false
    let description: Text?
    @ViewBuilder let actions: () -> Actions

    init(_ title: String, phosphor icon: String, tint: Color = .accentColor, filled: Bool = false,
         description: Text? = nil, @ViewBuilder actions: @escaping () -> Actions) {
        self.title = title
        self.icon = icon
        self.tint = tint
        self.filled = filled
        self.description = description
        self.actions = actions
    }

    var body: some View {
        VStack(spacing: 12) {
            TolariaEmblem(icon: icon, tint: tint, filled: filled)
            Text(title)
                .font(.title3.weight(.semibold))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            if let description {
                description
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            VStack(spacing: 8) { actions() }
                .buttonBorderShape(.capsule)
                .padding(.top, 4)
        }
        .frame(maxWidth: 320)
        .padding(.horizontal, 24)
        .padding(.vertical, 20)
        .frame(maxWidth: .infinity)
    }
}

extension TolariaEmptyState where Actions == EmptyView {
    init(_ title: String, phosphor icon: String, tint: Color = .accentColor, filled: Bool = false,
         description: Text? = nil) {
        self.init(title, phosphor: icon, tint: tint, filled: filled, description: description) { EmptyView() }
    }
}

struct NoteListEmptyState: View {
    @Environment(Workspace.self) private var model
    @Binding var query: String

    private var trimmedQuery: String { query.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        if !query.folded.isEmpty {
            filterEmpty
        } else if model.scope == .inbox {
            inboxZero
        } else if model.scope == .favorites {
            favoritesEmpty
        } else if model.scope == .archive {
            TolariaEmptyState(tr("noteList.empty.noArchived"), phosphor: "archive-box", tint: .secondary)
        } else {
            collectionEmpty
        }
    }

    private var favoritesEmpty: some View {
        TolariaEmptyState(tr("mobile.native.noFavorites"), phosphor: "star", tint: .orange,
                          description: Text(tr("mobile.native.noFavoritesHint"))) {
            Button(tr("mobile.native.seeAllNotes")) { model.show(.all) }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("favorites.seeAll")
        }
    }

    private var inboxZero: some View {
        TolariaEmptyState(tr("mobile.native.emptyInboxTitle"), phosphor: "check-circle", tint: .green,
                          description: Text(tr("mobile.native.emptyInboxBody"))) {
            Button(tr("command.note.newNote"), phosphor: "note-pencil") { model.create() }
                .buttonStyle(.borderedProminent)
            Button(tr("sidebar.nav.allNotes")) { model.show(.all) }
                .buttonStyle(.bordered)
        }
    }

    private var filterEmpty: some View {
        let label = tr("noteList.quickOpenCreate").replacingOccurrences(of: "{title}", with: trimmedQuery)
        return TolariaEmptyState(tr("noteList.noResults"), phosphor: "magnifying-glass", tint: .accentColor) {
            Button {
                model.create(title: trimmedQuery)
            } label: {
                HStack(spacing: 6) {
                    PhosphorMark("plus", size: 17).foregroundStyle(.white)
                    Text(label)
                }
            }
            .buttonStyle(.borderedProminent)
            Button(tr("common.cancel")) { query = "" }
                .buttonStyle(.bordered)
        }
    }

    private var collectionEmpty: some View {
        TolariaEmptyState(tr("noteList.empty.noNotes"), phosphor: collectionIcon, tint: .accentColor) {
            Button(tr("command.note.newNote"), phosphor: "note-pencil") { model.create() }
                .buttonStyle(.borderedProminent)
        }
    }

    private var collectionIcon: String {
        switch model.scope {
        case .folder: "folder"
        case .view: "funnel-simple"
        case .type: "cube"
        default: "tray"
        }
    }
}
