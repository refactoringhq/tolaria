import SwiftUI

struct ReadingPhoto: View {
    @Environment(Workspace.self) private var model
    let picture: ReadingImage
    let path: String
    let follow: (String) -> Void

    var body: some View {
        let local = picture.resolve(from: path, assets: model.assets)
        if let root = model.active?.root {
            let item = ReadingPictureRequest(root: root, local: local, remote: picture.remote)
            ReadingPictureView(picture: picture, request: item, follow: follow)
                .id(item)
        }
    }
}

private struct ReadingPictureRequest: Hashable {
    let root: URL
    let local: AssetReference?
    let remote: RemotePicture?

    func hash(into hasher: inout Hasher) {
        hasher.combine(root)
        hasher.combine(local)
        hasher.combine(remote?.url)
    }
}

private struct ReadingPictureView: View {
    @Environment(Workspace.self) private var model
    let picture: ReadingImage
    let request: ReadingPictureRequest
    let follow: (String) -> Void
    @State private var bitmap: CGImage?
    @State private var requested = false
    @State private var failed = false

    private var title: String {
        picture.alt.isEmpty ? tr("editor.imageLightbox.title") : picture.alt
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let bitmap {
                rendered(bitmap)
            } else if let remote = request.remote, !requested {
                Button {
                    requested = true
                    failed = false
                } label: {
                    Label(tr("editor.imageLightbox.title"), phosphor: "arrow-circle-down")
                    Text(verbatim: remote.host).font(.footnote).foregroundStyle(.secondary)
                }
                .buttonStyle(.bordered)
                .accessibilityIdentifier("note.reader.fetchImage")
            } else if !failed {
                ProgressView().frame(minHeight: 44)
            }
            if failed {
                Label(tr("filePreview.previewUnavailable"), phosphor: "image-broken")
                    .foregroundStyle(.secondary).font(.footnote)
            }
            if !picture.alt.isEmpty {
                Text(verbatim: picture.alt).font(.footnote).foregroundStyle(.secondary)
                    .accessibilityHidden(bitmap != nil)
            }
            if bitmap == nil, let link = picture.link {
                Button(tr("editor.formatting.link"), phosphor: "link") { follow(link) }
            }
        }
        .task(id: requested) { await load() }
        .onDisappear {
            requested = false
            bitmap = nil
        }
    }

    @ViewBuilder private func rendered(_ image: CGImage) -> some View {
        let pictureView = Image(decorative: image, scale: 1)
            .resizable().scaledToFit().frame(maxHeight: 440)
            .clipShape(RoundedRectangle(cornerRadius: 10))
            .accessibilityLabel(title)
        if let action = picture.action(local: request.local) {
            Button { open(action) } label: { pictureView }
                .buttonStyle(.plain)
                .accessibilityLabel(title)
        } else {
            pictureView.accessibilityHidden(false)
        }
    }

    private func open(_ action: ReadingImage.Action) {
        guard model.active?.root == request.root else { return }
        switch action {
        case .follow(let link): follow(link)
        case .file(let asset):
            if model.assets.contains(asset.path) { model.linkedAsset = asset }
        }
    }

    private func load() async {
        let result: CGImage?
        if let asset = request.local {
            result = await ReadingPictureLoader.shared.local(asset, root: request.root)
        } else if let remote = request.remote {
            guard requested else { return }
            result = try? await ReadingPictureLoader.shared.fetch(remote)
        } else {
            result = nil
        }
        guard !Task.isCancelled else { return }
        bitmap = result
        failed = result == nil
        if failed { requested = false }
    }
}

actor ReadingPictureLoader {
    static let shared = ReadingPictureLoader()
    private var thumbnails = [String: CGImage]()
    private var thumbnailOrder = [String]()
    private let thumbnailLimit = 96

    func cachedThumbnail(key: String, load: () -> CGImage?) -> CGImage? {
        if let cached = thumbnails[key] { return cached }
        guard let image = load() else { return nil }
        thumbnails[key] = image
        thumbnailOrder.append(key)
        if thumbnailOrder.count > thumbnailLimit {
            thumbnails.removeValue(forKey: thumbnailOrder.removeFirst())
        }
        return image
    }

    func local(_ asset: AssetReference, root: URL) -> CGImage? {
        guard !Task.isCancelled else { return nil }
        return AssetImage.load(asset, root: root, maxDimension: 1800)
    }

    func fetch(_ photo: RemotePicture, maxDimension: Int = 1800) async throws -> CGImage? {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.httpShouldSetCookies = false
        config.timeoutIntervalForResource = 10
        let session = URLSession(configuration: config, delegate: NoPictureRedirect(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        let (stream, response) = try await session.bytes(for: photo.request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200,
              photo.accepts(mime: http.mimeType, length: http.expectedContentLength) else { return nil }
        var data = Data()
        for try await byte in stream {
            guard data.count < RemotePicture.maximum else { return nil }
            data.append(byte)
        }
        try Task.checkCancellation()
        let temporary = try PreparedFile(name: "preview", bytes: data)
        return AssetImage.thumbnail(temporary, maxDimension: maxDimension)
    }
}

private final class NoPictureRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
