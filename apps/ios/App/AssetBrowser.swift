import SwiftUI

struct AssetBrowser: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var cache = ImageThumbnails()
    @State private var paths = [AssetReference]()
    @State private var query = ""
    @State private var type: AssetReference.Kind?
    @State private var loading = true
    var folder: String?

    private var title: String {
        if let folder { return (folder as NSString).lastPathComponent }
        return tr("mobile.native.files")
    }

    private var matches: [AssetReference] {
        paths.filter { file in
            (type == nil || type == file.kind) && (query.isEmpty || file.path.localizedCaseInsensitiveContains(query))
        }
    }

    var body: some View {
        NavigationStack {
            Group {
                if loading {
                    ProgressView()
                } else {
                    results(matches)
                }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: AssetReference.self) { asset in
                AssetDetail(asset: asset)
            }
            .searchable(text: $query)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("common.done")) { dismiss() }
                }
                ToolbarItem(placement: .topBarTrailing) { filters }
            }
        }
        .overlay(alignment: .bottom) { UndoNotice() }
        .task(id: model.assets) {
            let files = model.assets
            let parent = folder
            let entries = await Task.detached {
                files.compactMap(AssetReference.init)
                    .filter { $0.belongs(to: parent) }
                    .sorted { $0.path.localizedStandardCompare($1.path) == .orderedAscending }
            }.value
            guard !Task.isCancelled else { return }
            paths = entries
            loading = false
        }
        .id(model.active?.id)
    }

    private var filters: some View {
        Menu {
            Picker(tr("filePreview.file"), selection: $type) {
                Label(tr("noteList.filter.all"), systemImage: "square.grid.2x2").tag(AssetReference.Kind?.none)
                Label(tr("settings.allNotesVisibility.images"), systemImage: "photo")
                    .tag(AssetReference.Kind?.some(.image))
                Label(tr("settings.allNotesVisibility.pdfs"), systemImage: "doc.richtext")
                    .tag(AssetReference.Kind?.some(.pdf))
                Label(tr("filePreview.textFile"), systemImage: "text.alignleft")
                    .tag(AssetReference.Kind?.some(.text))
            }
        } label: {
            let symbol = type == nil ? "line.3.horizontal.decrease.circle" : "line.3.horizontal.decrease.circle.fill"
            Label(tr("filePreview.file"), systemImage: symbol)
        }
        .accessibilityIdentifier("files.filter")
    }

    @ViewBuilder private func results(_ entries: [AssetReference]) -> some View {
        if entries.isEmpty {
            ContentUnavailableView(tr("noteList.noResults"), systemImage: "doc.text.magnifyingglass")
        } else if type == .image && !textSize.isAccessibilitySize {
            ScrollView {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 146), spacing: 12)], spacing: 18) {
                    ForEach(entries) { asset in
                        NavigationLink(value: asset) {
                            VStack(alignment: .leading, spacing: 6) {
                                thumbnail(asset, gallery: true)
                                Text(asset.name).font(.subheadline.weight(.medium)).lineLimit(2)
                            }
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("asset." + asset.path)
                    }
                }
                .padding()
            }
        } else {
            List(entries) { asset in
                NavigationLink(value: asset) {
                    HStack(spacing: 12) {
                        thumbnail(asset, gallery: false).frame(width: 50, height: 50)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(asset.name).font(.body.weight(.medium)).lineLimit(2)
                            if !asset.folder.isEmpty {
                                Text(asset.folder).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                            }
                        }
                        Spacer(minLength: 0)
                        PendingIndicator(path: asset.path)
                    }
                    .padding(.vertical, 3)
                }
                .accessibilityIdentifier("asset." + asset.path)
            }
            .listStyle(.plain)
        }
    }

    private func thumbnail(_ asset: AssetReference, gallery: Bool) -> some View {
        AssetTile(asset: asset, cache: cache, root: model.active?.root)
            .aspectRatio(1, contentMode: .fit)
            .clipShape(.rect(cornerRadius: gallery ? 14 : 9))
            .accessibilityHidden(true)
    }
}

private struct AssetTile: View {
    let asset: AssetReference
    let cache: ImageThumbnails
    let root: URL?
    @State private var picture: CGImage?

    var body: some View {
        Rectangle()
            .fill(.quaternary)
            .overlay {
                if let picture {
                    Image(decorative: picture, scale: 1)
                        .resizable()
                        .scaledToFill()
                } else {
                    Image(systemName: asset.icon).font(.title2).foregroundStyle(.secondary)
                }
            }
            .task(id: asset.id) {
                guard asset.kind == .image, let root else { return }
                let thumbnail = await cache.load(asset, root: root)
                if !Task.isCancelled { picture = thumbnail }
            }
    }
}

extension AssetReference {
    var icon: String {
        switch kind {
        case .image: "photo"
        case .pdf: "doc.richtext"
        case .text: "doc.text"
        case .binary: "doc"
        }
    }

    func belongs(to folder: String?) -> Bool {
        guard let folder else { return true }
        return path.hasPrefix(folder + "/")
    }
}

private actor ImageThumbnails {
    private let cache = NSCache<NSString, CGImage>()

    init() {
        cache.totalCostLimit = 24 * 1024 * 1024
    }

    func load(_ asset: AssetReference, root: URL) -> CGImage? {
        guard !Task.isCancelled else { return nil }
        let key = root.appendingPathComponent(asset.path).path as NSString
        if let prior = cache.object(forKey: key) { return prior }
        guard let thumbnail = AssetImage.load(asset, root: root, maxDimension: 480) else { return nil }
        cache.setObject(thumbnail, forKey: key, cost: thumbnail.bytesPerRow * thumbnail.height)
        return thumbnail
    }
}
