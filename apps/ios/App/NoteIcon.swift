import SwiftUI

struct NoteIcon: View {
    @Environment(Workspace.self) private var model
    @ScaledMetric(relativeTo: .body) private var size = 16.0
    static let catalog = NoteIconCatalog(names: Phosphor.icons.keys)
    let value: String?
    var fallbackType: String?

    var body: some View {
        Group {
            switch Self.catalog.resolve(value) {
            case .emoji(let glyph):
                Text(verbatim: glyph).font(.system(size: size))
            case .phosphor(let name):
                Text(verbatim: Phosphor.glyph(name)).font(.custom("Phosphor", size: size))
            case .remote(let photo):
                if let bitmap = model.iconPreviews[photo.url] {
                    Image(decorative: bitmap, scale: 1)
                        .resizable().scaledToFill()
                        .frame(width: size, height: size)
                        .clipShape(RoundedRectangle(cornerRadius: 2))
                } else {
                    fallback
                }
            case nil:
                fallback
            }
        }
        .accessibilityHidden(true)
    }

    @ViewBuilder private var fallback: some View {
        if let fallbackType { TypeBadge(name: fallbackType) }
    }
}

struct NoteIconRow: View {
    @Environment(Workspace.self) private var model
    let editor: EditorSession

    var body: some View {
        let value = editor.note.noteIcon
        NavigationLink {
            NoteIconEditor(editor: editor).id(editor.id)
        } label: {
            LabeledContent(tr("customize.icon")) {
                NoteIcon(value: value)
                Text(value ?? tr("inspector.properties.none")).lineLimit(1).truncationMode(.middle)
            }
        }
        .disabled(!editor.note.acceptsNoteIcon || model.syncing || model.busy)
        .accessibilityIdentifier("inspector.icon")
        if case .remote(let photo) = NoteIcon.catalog.resolve(value), model.iconPreviews[photo.url] == nil {
            RemoteIconPreview(photo: photo).id(photo.url)
        }
    }
}

/// Like reader images, a URL in a note cannot start a request simply by appearing on screen.
private struct RemoteIconPreview: View {
    @Environment(Workspace.self) private var model
    let photo: RemotePicture
    @State private var requested = false
    @State private var failed = false

    var body: some View {
        Button {
            failed = false
            requested = true
        } label: {
            HStack {
                Label(tr("editor.imageLightbox.title"), systemImage: "arrow.down.circle")
                Spacer()
                Text(verbatim: photo.host).font(.footnote).foregroundStyle(.secondary)
                if requested { ProgressView() }
            }
        }
        .accessibilityIdentifier("inspector.icon.fetch")
        .disabled(requested)
        .task(id: requested) {
            guard requested, let vault = model.active else { return }
            defer { requested = false }
            let image = try? await ReadingPictureLoader.shared.fetch(photo, maxDimension: 96)
            guard !Task.isCancelled, model.active == vault else { return }
            guard let image else { failed = true; return }
            if model.iconPreviews.count >= 32, let key = model.iconPreviews.keys.first {
                model.iconPreviews.removeValue(forKey: key)
            }
            model.iconPreviews[photo.url] = image
        }
        if failed {
            Text(tr("filePreview.previewUnavailable")).foregroundStyle(.secondary)
        }
    }
}
