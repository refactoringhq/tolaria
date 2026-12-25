import Foundation
import ImageIO

/// Own a private snapshot for the lifetime of a preview and any export work using it.
final class PreparedFile: Sendable {
    let url: URL
    private let directory: URL

    convenience init(name: String, bytes: Data) throws {
        try self.init(name: name) { try bytes.write(to: $0, options: .atomic) }
    }

    convenience init(asset: AssetReference, root: URL) throws {
        try self.init(name: asset.name) { output in
            try Self.copy(asset, root: root, to: output)
        }
    }

    private init(name: String, create: (URL) throws -> Void) throws {
        guard !name.isEmpty, !name.hasPrefix("."), !name.contains("/"), !name.contains("\\"),
              name.rangeOfCharacter(from: .controlCharacters) == nil else { throw WorkspaceFileError.invalidPath }
        let manager = FileManager.default
        directory = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        url = directory.appendingPathComponent(name, isDirectory: false)
        try manager.createDirectory(at: directory, withIntermediateDirectories: false,
                                    attributes: [.posixPermissions: 0o700])
        do {
            try create(url)
        } catch {
            try? manager.removeItem(at: directory)
            throw error
        }
    }

    deinit {
        try? FileManager.default.removeItem(at: directory)
    }

    func textBytes() throws -> Data {
        try Data(contentsOf: url, options: .mappedIfSafe)
    }

    private static func copy(_ asset: AssetReference, root: URL, to output: URL) throws {
        let access = root.startAccessingSecurityScopedResource()
        defer { if access { root.stopAccessingSecurityScopedResource() } }
        let input = try workspaceFileURL(root: root, path: asset.path)
        var problem: NSError?
        var copied: Result<Void, Error>?
        NSFileCoordinator().coordinate(readingItemAt: input, options: [], error: &problem) { coordinated in
            copied = Result {
                let current = try workspaceFileURL(root: root, path: asset.path)
                guard current.standardizedFileURL == coordinated.standardizedFileURL else {
                    throw WorkspaceFileError.externalChange
                }
                try Self.requireRegularFile(at: coordinated)
                try FileManager.default.copyItem(at: coordinated, to: output)
                try Self.requireRegularFile(at: output)
            }
        }
        if let problem { throw problem }
        guard let copied else { throw WorkspaceFileError.coordinationFailed }
        try copied.get()
    }

    private static func requireRegularFile(at url: URL) throws {
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
        guard values.isRegularFile == true, values.isSymbolicLink == false else {
            throw WorkspaceFileError.invalidPath
        }
    }
}

enum AssetImage {
    static func load(_ asset: AssetReference, root: URL, maxDimension: Int = 2000) -> CGImage? {
        guard asset.kind == .image, let file = try? PreparedFile(asset: asset, root: root) else { return nil }
        return thumbnail(file, maxDimension: maxDimension)
    }

    static func thumbnail(_ file: PreparedFile, maxDimension: Int) -> CGImage? {
        guard let source = CGImageSourceCreateWithURL(file.url as CFURL, nil),
              let type = CGImageSourceGetType(source), supported.contains(type as String) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxDimension
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }

    private static let supported: Set<String> = [
        "public.png", "public.jpeg", "public.heic", "public.heif", "public.avif", "public.tiff", "public.webp",
        "com.compuserve.gif", "com.microsoft.bmp", "org.webmproject.webp"
    ]
}
