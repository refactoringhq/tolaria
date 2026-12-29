import UIKit

@MainActor
struct EditorPictureSource {
    let root: URL
    let path: String
    let assets: [String]
    let revision: UUID
    let session: UUID
    let open: (AssetReference) -> Void

    init?(_ model: Workspace, editing editor: EditorSession) {
        guard let vault = model.active, !editor.raw else { return nil }
        root = vault.root
        path = editor.note.path
        assets = model.assets
        revision = model.assetRevision
        session = editor.id
        open = { [weak model, weak editor, revision] file in
            guard let model, let editor, model.editor === editor, !editor.raw, !editor.suspended,
                  model.active == vault, model.assetRevision == revision, model.assets.contains(file.path),
                  editor.finishComposition() else { return }
            editor.focused = false
            model.linkedAsset = file
        }
    }
}

final class EditorPictureButton: UIButton {
    private let file: AssetReference
    private let dimension: Int
    private var loading: Task<Void, Never>?

    init(_ picture: EditorPictureRow.Picture, source: EditorPictureSource, pixels: Int) {
        file = picture.file
        dimension = pixels
        super.init(frame: .zero)
        backgroundColor = .secondarySystemGroupedBackground
        layer.cornerRadius = 14
        layer.cornerCurve = .continuous
        clipsToBounds = true
        isEnabled = false
        isAccessibilityElement = false
        accessibilityLabel = picture.label
        imageView?.contentMode = .scaleAspectFit
        contentVerticalAlignment = .fill
        contentHorizontalAlignment = .fill
        addAction(UIAction { _ in source.open(picture.file) }, for: .touchUpInside)
        load(picture, root: source.root)
    }

    required init?(coder: NSCoder) { nil }

    private func load(_ picture: EditorPictureRow.Picture, root: URL) {
        loading = Task { [weak self, dimension] in
            let bitmap = await ReadingPictureLoader.shared.preview(picture.file, root: root, pixels: dimension)
            guard !Task.isCancelled, let self else { return }
            guard let bitmap else {
                setImage(UIImage.phosphor("image-broken"), for: .normal)
                imageView?.contentMode = .center
                accessibilityValue = tr("filePreview.previewUnavailable")
                isAccessibilityElement = true
                return
            }
            isEnabled = true
            setImage(UIImage(cgImage: bitmap), for: .normal)
            imageView?.contentMode = bitmap.width >= bitmap.height ? .scaleAspectFill : .scaleAspectFit
            accessibilityIdentifier = "note.picture.\(picture.index)"
            isAccessibilityElement = true
            guard !UIAccessibility.isReduceMotionEnabled else { return }
            imageView?.alpha = 0
            UIView.animate(withDuration: 0.18) { self.imageView?.alpha = 1 }
        }
    }

    func matches(_ picture: EditorPictureRow.Picture, pixels: Int) -> Bool {
        dimension >= pixels && file == picture.file && accessibilityLabel == picture.label
    }

    func discard() {
        loading?.cancel()
        removeFromSuperview()
    }
}

private extension ReadingPictureLoader {
    func preview(_ file: AssetReference, root: URL, pixels: Int) -> CGImage? {
        guard !Task.isCancelled else { return nil }
        return AssetImage.load(file, root: root, maxDimension: pixels)
    }
}
