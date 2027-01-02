import PDFKit
import SwiftUI

struct LocalPDF: View {
    let file: PreparedFile
    @State private var reader: PDFReader?
    @State private var unavailable: URL?

    var body: some View {
        Group {
            if let reader, reader.file.url == file.url {
                VStack(spacing: 0) {
                    PDFFindBar(reader: reader)
                    PDFPages(reader: reader)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .accessibilityLabel(file.url.lastPathComponent)
                        .accessibilityIdentifier("file.pdf")
                    PDFPageBar(reader: reader)
                }
                .id(file.url)
                .onReceive(NotificationCenter.default.publisher(for: .PDFViewPageChanged)) {
                    reader.pageChanged($0.object as? PDFView)
                }
                .onDisappear { reader.clearSearch() }
            } else if unavailable == file.url {
                UnsupportedFile()
            } else {
                ProgressView()
            }
        }
        .task(id: file.url) {
            guard !Task.isCancelled, reader?.file.url != file.url else { return }
            reader = PDFReader(file: file)
            unavailable = reader == nil ? file.url : nil
        }
    }
}

private struct PDFPages: UIViewRepresentable {
    let reader: PDFReader

    func makeUIView(context: Context) -> PDFView {
        let view = OfflinePDF()
        view.autoScales = true
        view.displayDirection = .vertical
        view.displayMode = .singlePageContinuous
        view.displaysPageBreaks = true
        view.backgroundColor = .secondarySystemBackground
        view.document = reader.document
        reader.view = view
        return view
    }

    func updateUIView(_ uiView: PDFView, context: Context) {
        if uiView.document !== reader.document {
            uiView.document = reader.document
            reader.view = uiView
        }
    }

    // Only navigation inside this PDF is interactive. Never open external URLs, files or form submissions.
    private final class OfflinePDF: PDFView {
        override func perform(_ action: PDFAction) {
            if action is PDFActionGoTo { super.perform(action) }
        }
    }
}

struct LocalPicture: UIViewRepresentable {
    let image: CGImage
    let label: String
    let rotation: PreviewRotation
    let controls: Controls

    @MainActor @Observable
    final class Controls {
        @ObservationIgnored fileprivate weak var viewport: ZoomingPicture?
        fileprivate(set) var zoomed = false

        func toggle() { viewport?.toggle() }
    }

    private var orientation: UIImage.Orientation {
        switch rotation {
        case .upright: .up
        case .right: .right
        case .down: .down
        case .left: .left
        }
    }

    func makeUIView(context: Context) -> UIScrollView {
        let zoom = ZoomingPicture(frame: .zero)
        zoom.controls = controls
        controls.viewport = zoom
        zoom.picture.image = UIImage(cgImage: image, scale: 1, orientation: orientation)
        zoom.picture.sizeToFit()
        zoom.contentSize = zoom.picture.bounds.size
        zoom.picture.accessibilityLabel = label
        zoom.picture.isAccessibilityElement = true
        zoom.addSubview(zoom.picture)
        zoom.delegate = zoom
        zoom.contentInsetAdjustmentBehavior = .never
        zoom.showsVerticalScrollIndicator = false
        zoom.showsHorizontalScrollIndicator = false
        let tap = UITapGestureRecognizer(target: zoom, action: #selector(ZoomingPicture.enlarge(_:)))
        tap.numberOfTapsRequired = 2
        zoom.addGestureRecognizer(tap)
        return zoom
    }

    func updateUIView(_ uiView: UIScrollView, context: Context) {
        uiView.accessibilityIdentifier = "file.image"
    }

    fileprivate final class ZoomingPicture: UIScrollView, UIScrollViewDelegate {
        let picture = UIImageView()
        weak var controls: Controls?
        private var previousSize = CGSize.zero
        private var projection: PictureZoom?
        private var focus = CGPoint(x: 0.5, y: 0.5)
        private var magnification: CGFloat = 1

        func viewForZooming(in scrollView: UIScrollView) -> UIView? { picture }

        override func layoutSubviews() {
            super.layoutSubviews()
            if previousSize != bounds.size {
                guard let next = PictureZoom(image: picture.bounds.size, viewport: bounds.size) else { return }
                previousSize = bounds.size
                projection = next
                resize(next)
            }
            guard let projection else { return }
            picture.center = CGPoint(x: max(bounds.width, contentSize.width) / 2,
                                     y: max(bounds.height, contentSize.height) / 2)
            let frame = picture.frame
            focus = CGPoint(x: (bounds.midX - frame.minX) / frame.width,
                            y: (bounds.midY - frame.minY) / frame.height)
            magnification = max(1, zoomScale / minimumZoomScale)
            syncControls(zoomed: projection.isZoomed(zoomScale))
        }

        private func resize(_ next: PictureZoom) {
            // Change the range before adjusting the zoom, including for small
            // images that fit at more than one point per source pixel.
            maximumZoomScale = max(maximumZoomScale, next.maximum)
            minimumZoomScale = next.fit
            maximumZoomScale = next.maximum
            zoomScale = next.scale(for: magnification)
            contentOffset = next.offset(for: focus, content: contentSize)
        }

        private func syncControls(zoomed: Bool) {
            guard let controls, controls.zoomed != zoomed else { return }
            // Layout may be part of a SwiftUI update. Read the live scale once that update ends.
            DispatchQueue.main.async { [weak self] in
                guard let self, controls.viewport === self, let projection = self.projection else { return }
                controls.zoomed = projection.isZoomed(self.zoomScale)
            }
        }

        @objc func enlarge(_ recognizer: UITapGestureRecognizer) {
            toggle(at: recognizer.location(in: picture))
        }

        func toggle(at point: CGPoint? = nil) {
            guard let projection else { return }
            let animated = !UIAccessibility.isReduceMotionEnabled
            if projection.isZoomed(zoomScale) {
                setZoomScale(minimumZoomScale, animated: animated)
                return
            }
            let rect = point.map { projection.doubleTapRect(at: $0) } ?? projection.centeredRect
            zoom(to: rect, animated: animated)
        }
    }
}

struct UnsupportedFile: View {
    var body: some View {
        PhosphorUnavailable(tr("filePreview.previewUnavailable"), phosphor: "file",
                               description: Text(tr("filePreview.previewUnavailableDescription")))
            .accessibilityIdentifier("file.unavailable")
    }
}

struct LiteralText: View {
    let text: String

    var body: some View {
        GeometryReader { frame in
            ScrollView([.horizontal, .vertical]) {
                Text(verbatim: text)
                    .font(.system(.body, design: .monospaced))
                    .textSelection(.enabled)
                    .fixedSize(horizontal: true, vertical: true)
                    .padding()
                    .frame(minWidth: frame.size.width, minHeight: frame.size.height, alignment: .topLeading)
            }
        }
        .accessibilityIdentifier("file.text")
    }
}

struct SpreadsheetFallback: View {
    let editor: EditorSession

    var body: some View {
        VStack(spacing: 0) {
            SheetExplanation()
            LiteralText(text: Note(path: editor.note.path, source: editor.source, modified: editor.note.modified).body)
            Button(tr("editor.toolbar.rawOpen"), phosphor: "code") {
                if !editor.raw { editor.toggleSource() }
            }
            .buttonStyle(.bordered)
            .padding()
            .accessibilityIdentifier("sheet.source")
        }
    }
}

struct SheetExplanation: View {
    var body: some View {
        Label(tr("mobile.editor.spreadsheetUnsupported"), phosphor: "table")
            .font(.callout)
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
            .background(.bar)
    }
}
