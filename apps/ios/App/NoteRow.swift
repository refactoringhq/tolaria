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
    var draft: EditorSession?
    @Environment(\.tabletListVisible) private var listVisible

    private var rowText: NoteRowPreview {
        guard listVisible, let draft, !draft.raw, draft.note.path == note.path else {
            return NoteRowPreview(note: note)
        }
        let placeholder = draft.createdUntitled ? tr("command.note.newNote") : nil
        return NoteRowPreview(note: note, draft: draft.text, placeholder: placeholder)
    }

    var body: some View {
        let request = NoteThumbnail.Request(note: note, vault: model.active, revision: model.assetRevision)
        let label = rowText
        return HStack(alignment: .top, spacing: 10) {
            NoteIcon(value: note.noteIcon, fallbackType: note.type)
                .frame(width: iconWidth, height: iconWidth)
            VStack(alignment: .leading, spacing: 4) {
                heading(label.title)
                HStack(alignment: .top, spacing: 10) {
                    if !label.snippet.isEmpty || draft?.createdUntitled == true {
                        // Reserve the first preview line at the user's current text size.
                        content(label.snippet.isEmpty ? " " : label.snippet)
                            .accessibilityHidden(label.snippet.isEmpty)
                            .modifier(LibraryText(.preview, tablet: tablet))
                            .foregroundStyle(.libraryDetail)
                            .lineSpacing(1)
                            .lineLimit(textSize.isAccessibilitySize ? 3 : 2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if tablet {
                        Spacer(minLength: 0)
                        picture(request, size: 50)
                    }
                }
                ListPropertyChips(note: note, keys: display)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if !tablet { picture(request, size: 60) }
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .alignmentGuide(.listRowSeparatorLeading) { _ in iconWidth + 10 }
        .task(id: request) { await loadPreview(request) }
    }

    @ViewBuilder private func picture(_ request: NoteThumbnail.Request, size: CGFloat) -> some View {
        if !textSize.isAccessibilitySize {
            if let preview, preview.request.matches(request, departing: model.library[note.path] == nil) {
                if let image = preview.image {
                    Image(decorative: image, scale: 1)
                        .resizable().scaledToFill()
                        .frame(width: size, height: size)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                }
            } else if !model.assets.isEmpty, NoteThumbnail.mayHavePicture(in: note.body) {
                // Keep both the text width and row height stable until the local image resolves.
                Color.clear.frame(width: size, height: size)
            }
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
                Text(note.modified, style: .time)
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

    private func loadPreview(_ request: NoteThumbnail.Request) async {
        guard let vault = request.vault, !model.assets.isEmpty, NoteThumbnail.mayHavePicture(in: note.body) else {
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

/// Use the same Dynamic Type scale during the cached preview and the live list.
struct LibraryText: ViewModifier {
    struct Role {
        let phone: (size: CGFloat, tracking: CGFloat)
        let tablet: (size: CGFloat, tracking: CGFloat)
        let weight: Font.Weight
        let style: Font.TextStyle

        static let collection = Role(phone: (35, -1.5), tablet: (30, -1.1), weight: .bold, style: .largeTitle)
        static let count = Role(phone: (22, -0.8), tablet: (19, -0.25), weight: .regular, style: .title2)
        static let day = Role(phone: (19, -0.55), tablet: (17, -0.5), weight: .semibold, style: .headline)
        static let title = Role(phone: (17, -0.46), tablet: (16, -0.4), weight: .semibold, style: .body)
        static let preview = Role(phone: (15, -0.2), tablet: (14, -0.14), weight: .regular, style: .subheadline)
        static let time = Role(phone: (13, -0.15), tablet: (12, -0.15), weight: .regular, style: .footnote)
    }

    @Environment(\.dynamicTypeSize) private var textSize
    @ScaledMetric private var size: CGFloat
    private let tracking: CGFloat
    private let weight: Font.Weight

    init(_ role: Role, tablet: Bool) {
        let metrics = tablet ? role.tablet : role.phone
        _size = ScaledMetric(wrappedValue: metrics.size, relativeTo: role.style)
        tracking = metrics.tracking
        weight = role.weight
    }

    func body(content: Content) -> some View {
        content.font(.system(size: size, weight: weight))
            .tracking(textSize.isAccessibilitySize ? 0 : tracking)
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
                .lineLimit(2)
            Text(count, format: .number)
                .modifier(LibraryText(.count, tablet: tablet))
                .foregroundStyle(.libraryDetail)
                .contentTransition(.numericText())
                .layoutPriority(1)
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

struct DayHeading: View {
    let date: Date
    let tablet: Bool

    var body: some View {
        Text(label)
            .foregroundStyle(Color.primary)
            .modifier(LibraryText(.day, tablet: tablet))
            .textCase(nil)
            .padding(.top, 8)
            .accessibilityAddTraits(.isHeader)
    }

    var label: String {
        if Calendar.current.isDateInToday(date) { return tr("pulse.today") }
        if Calendar.current.isDateInYesterday(date) { return tr("pulse.yesterday") }
        return date.formatted(date: .abbreviated, time: .omitted)
    }
}
