import SwiftUI

extension ShapeStyle where Self == Color {
    // Previews and times also sit over tinted selections and the search material.
    static var libraryDetail: Color {
        Color(uiColor: UIColor { traits in
            UIColor.label.withAlphaComponent(traits.accessibilityContrast == .high ? 0.84 : 0.62)
        })
    }
}

struct NoteRow: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    @ScaledMetric private var iconWidth = 24.0
    @State private var preview: Preview?
    let note: Note
    let tablet: Bool
    var display: [String] = []
    var highlight: ((String) -> AttributedString)?
    var searchExcerpt: String?
    var draft: EditorSession?
    var preferences = ListAppearancePreferences()
    @Environment(\.tabletListVisible) private var listVisible

    private var rowText: NoteRowPreview {
        guard listVisible, let draft, !draft.raw, draft.note.path == note.path else {
            return NoteRowPreview(note: note)
        }
        let placeholder = draft.createdUntitled ? tr("command.note.newNote") : nil
        return NoteRowPreview(note: note, draft: draft.text, placeholder: placeholder)
    }

    var body: some View {
        let style = preferences.style
        let request = style.showsImages && note.canPreviewBody
            ? NoteThumbnail.Request(note: note, vault: model.active, revision: model.assetRevision) : nil
        let label = rowText
        let snippet = searchExcerpt ?? label.snippet
        return HStack(alignment: .top, spacing: tablet ? 9 : 10) {
            NoteIcon(value: note.noteIcon, fallbackType: note.type)
                .frame(width: iconWidth, height: iconWidth)
            VStack(alignment: .leading, spacing: tablet ? 4 : 3) {
                heading(label.title)
                HStack(alignment: .top, spacing: 10) {
                    if !snippet.isEmpty || draft?.createdUntitled == true {
                        // Reserve the first preview line at the user's current text size.
                        content(snippet.isEmpty ? " " : snippet)
                            .accessibilityHidden(snippet.isEmpty)
                            .modifier(LibraryText(.preview, tablet: tablet))
                            .foregroundStyle(.libraryDetail)
                            .lineSpacing(1)
                            .lineLimit(style.lineLimit)
                            .fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    if tablet, let request { picture(request) }
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
                ListPropertyChips(note: note, keys: display)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if !tablet, let request { picture(request) }
        }
        .frame(minHeight: tablet && style.lineLimit > 1 ? 64 : 46)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .alignmentGuide(.listRowSeparatorLeading) { _ in iconWidth + 10 }
        .task(id: request) { await loadPreview(request) }
    }

    @ViewBuilder private func picture(_ request: NoteThumbnail.Request) -> some View {
        let size = tablet ? CGSize(width: 52, height: 40) : CGSize(width: 46, height: 44)
        if let preview, preview.request.matches(request, departing: model.library[note.path] == nil) {
            if let image = preview.image {
                Image(decorative: image, scale: 1)
                    .resizable().scaledToFill()
                    .frame(width: size.width, height: size.height)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
            }
        } else if !model.assets.isEmpty, NoteThumbnail.mayHavePicture(in: note.body) {
            // Keep both the text width and row height stable until the local image resolves.
            Color.clear.frame(width: size.width, height: size.height)
        }
    }

    private func content(_ value: String) -> Text {
        if let highlight { return Text(highlight(value)) }
        return Text(value)
    }

    private func heading(_ title: String) -> some View {
        let layout = textSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 6))
        return layout {
            content(title)
                .modifier(LibraryText(.title, tablet: tablet))
                .foregroundStyle(tablet && draft != nil ? Color.selectedNoteTitle : Color.primary)
                .lineLimit(textSize.isAccessibilitySize ? nil : 1)
                .fixedSize(horizontal: false, vertical: true)
            if !textSize.isAccessibilitySize { Spacer(minLength: 0) }
            HStack(spacing: 5) {
                PendingIndicator(path: note.path)
                if model.pendingRows.state(of: note).favorite {
                    PhosphorMark("star", size: 14, filled: true)
                        .foregroundStyle(.orange)
                        .accessibilityHidden(false)
                        .accessibilityLabel(tr("sidebar.group.favorites"))
                }
                LibraryStamp(date: note.modified)
                    .modifier(LibraryText(.time, tablet: tablet))
                    .foregroundStyle(.libraryDetail)
            }
            .fixedSize()
        }
    }

    private struct Preview {
        let request: NoteThumbnail.Request
        let image: CGImage?
    }

    private func loadPreview(_ request: NoteThumbnail.Request?) async {
        guard let request, let vault = request.vault, !model.assets.isEmpty,
              NoteThumbnail.mayHavePicture(in: note.body) else {
            preview = nil
            return
        }
        if let preview, preview.request.matches(request, departing: model.library[note.path] == nil) { return }
        let result = await ReadingPictureLoader.shared.listImage(
            for: note, assets: model.assets, root: vault.root, revision: request.revision
        )
        guard !Task.isCancelled, vault == model.active, request.revision == model.assetRevision else { return }
        preview = Preview(request: request, image: result)
    }
}

private extension ReadingPictureLoader {
    func listImage(for note: Note, assets: [String], root: URL, revision: UUID) -> CGImage? {
        guard !Task.isCancelled, let file = NoteThumbnail.first(in: note.body, path: note.path, assets: assets),
              !Task.isCancelled else { return nil }
        return cachedThumbnail(key: "\(root.path)|\(file.path)|\(revision.uuidString)") {
            AssetImage.load(file, root: root, maxDimension: 360)
        }
    }
}

private extension Color {
    static let selectedNoteTitle = Color(uiColor: UIColor { traits in
        if traits.accessibilityContrast == .high { return .label }
        return traits.userInterfaceStyle == .dark
            ? UIColor(red: 197/255, green: 217/255, blue: 1, alpha: 1)
            : UIColor(red: 8/255, green: 62/255, blue: 185/255, alpha: 1)
    })
}

/// Use the same Dynamic Type scale during the cached preview and the live list.
struct LibraryText: ViewModifier {
    struct Role {
        let phone: (size: CGFloat, tracking: CGFloat)
        let tablet: (size: CGFloat, tracking: CGFloat)
        let face: String
        let style: Font.TextStyle

        static let collection = Role(phone: (36, -0.7), tablet: (27, 0), face: "InterTight-Bold", style: .largeTitle)
        static let count = Role(phone: (20, -0.5), tablet: (16, 0), face: "InterVariable-TextMedium", style: .title2)
        static let day = Role(phone: (19, 0), tablet: (14, -0.14), face: "InterVariable-TextSemiBold", style: .headline)
        static let title = Role(phone: (16.5, -0.26), tablet: (15, -0.18),
                                face: "InterVariable-TextSemiBold", style: .body)
        static let preview = Role(phone: (14.5, -0.2), tablet: (14, -0.14),
                                  face: "InterVariable-Text", style: .subheadline)
        static let time = Role(phone: (13, -0.15), tablet: (12, 0), face: "InterVariable-Text", style: .footnote)
    }

    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.legibilityWeight) private var legibility
    private let font: Font
    private let tracking: CGFloat

    init(_ role: Role, tablet: Bool) {
        let metrics = tablet ? role.tablet : role.phone
        font = .custom(role.face, size: metrics.size, relativeTo: role.style)
        tracking = metrics.tracking
    }

    func body(content: Content) -> some View {
        content.font(legibility == .bold ? font.bold() : font)
            .tracking(textSize.isAccessibilitySize ? 0 : tracking)
    }
}

struct TabletCollectionHeading: ToolbarContent {
    let title: String
    let count: Int

    var body: some ToolbarContent {
        ToolbarItem(placement: .principal) {
            CollectionHeading(title: title, tablet: true, count: count)
                .minimumScaleFactor(0.82)
        }
    }
}

struct CollectionHeading: View {
    let title: String
    let tablet: Bool
    let count: Int

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(title)
                .modifier(LibraryText(.collection, tablet: tablet))
                .lineLimit(tablet ? 1 : 2)
            if count > 0 || tablet && count == 0 {
                Text(count, format: .number)
                    .modifier(LibraryText(.count, tablet: tablet))
                    .foregroundStyle(.libraryDetail)
                    .contentTransition(.numericText())
                    .layoutPriority(1)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

struct DayHeading: View {
    let label: LibraryDatePolicy.Label
    let tablet: Bool

    var body: some View {
        Text(title)
            .foregroundStyle(tablet ? Color.libraryDetail : Color.primary)
            .modifier(LibraryText(.day, tablet: tablet))
            .textCase(nil)
            .padding(.top, tablet ? 0 : 3)
            .accessibilityAddTraits(.isHeader)
    }

    private var title: String {
        switch label {
        case .today: tr("pulse.today")
        case .yesterday: tr("pulse.yesterday")
        case .earlier: tr("mobile.native.earlier")
        case .earlierThisWeek: tr("mobile.native.earlierThisWeek")
        case .date(let date): date.formatted(date: .abbreviated, time: .omitted)
        }
    }
}
