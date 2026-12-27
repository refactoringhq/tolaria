import SwiftUI

struct NoteRow: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var textSize
    @ScaledMetric private var iconWidth = 24.0
    @State private var preview: Preview?
    let note: Note
    let tablet: Bool
    var display: [String] = []

    var body: some View {
        let request = NoteThumbnail.Request(note: note, vault: model.active, revision: model.assetRevision)
        return HStack(alignment: .top, spacing: 10) {
            NoteIcon(value: note.noteIcon, fallbackType: note.type)
                .frame(width: iconWidth, height: iconWidth)
            VStack(alignment: .leading, spacing: 4) {
                heading
                HStack(alignment: .top, spacing: 10) {
                    if !note.snippet.isEmpty {
                        Text(note.snippet)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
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

    private var heading: some View {
        let layout = textSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 6))
        return layout {
            Text(note.title)
                .font(.body.weight(.semibold))
                .lineLimit(textSize.isAccessibilitySize ? nil : 1)
                .fixedSize(horizontal: false, vertical: true)
            if !textSize.isAccessibilitySize { Spacer(minLength: 0) }
            HStack(spacing: 5) {
                PendingIndicator(path: note.path)
                if model.pendingRows.state(of: note).favorite {
                    PhosphorMark("star", size: 14)
                        .foregroundStyle(.orange)
                        .accessibilityHidden(false)
                        .accessibilityLabel(tr("sidebar.group.favorites"))
                }
                Text(note.modified, style: .time)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            .fixedSize()
        }
    }

    private struct Preview {
        let request: NoteThumbnail.Request
        let image: CGImage?
    }

    private func loadPreview(_ request: NoteThumbnail.Request) async {
        guard let vault = request.vault, !model.assets.isEmpty else {
            preview = nil
            return
        }
        if let preview, preview.request.matches(request, departing: model.library[note.path] == nil) { return }
        let result = await ReadingPictureLoader.shared.listImage(for: note, assets: model.assets, root: vault.root)
        guard !Task.isCancelled, vault == model.active, request.revision == model.assetRevision else { return }
        preview = Preview(request: request, image: result)
    }
}

private extension ReadingPictureLoader {
    func listImage(for note: Note, assets: [String], root: URL) -> CGImage? {
        guard !Task.isCancelled, let file = NoteThumbnail.first(in: note.body, path: note.path, assets: assets),
              !Task.isCancelled else { return nil }
        return AssetImage.load(file, root: root, maxDimension: 360)
    }
}

struct CollectionHeading: View {
    let title: String
    let tablet: Bool
    let count: Int

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(title)
                .font(tablet ? .title.bold() : .largeTitle.bold())
                .lineLimit(2)
                .tracking(-0.9)
            Text(count, format: .number)
                .font(.title3.weight(.medium))
                .foregroundStyle(.secondary)
                .contentTransition(.numericText())
                .layoutPriority(1)
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

struct DayHeading: View {
    let date: Date

    var body: some View {
        Text(label)
            .foregroundStyle(Color.primary)
            .font(.title3.weight(.semibold))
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
