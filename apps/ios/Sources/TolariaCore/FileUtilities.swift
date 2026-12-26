import Foundation

extension NoteLink {
    enum Destination: Equatable {
        case note(Note)
        case asset(AssetReference)
    }

    /// The URL has already been decoded once. Resolve only in the selected
    /// vault, with no second decoding, relative paths or filename fallbacks.
    func destination(in library: Library, assets: [String]) -> Destination? {
        if let note = library[path] { return .note(note) }
        guard assets.contains(path), let asset = AssetReference(path) else { return nil }
        return .asset(asset)
    }
}

/// Keep a linked vault's security scope alive while the Files picker is visible.
final class VaultFolderAccess: Identifiable, Sendable {
    let url: URL
    private let scopedRoot: URL?

    init(root: URL, folder: String) throws {
        guard root.isFileURL else { throw WorkspaceFileError.invalidPath }
        let scoped = root.startAccessingSecurityScopedResource()
        do {
            try Self.requireDirectory(root)
            let directory = try folder.isEmpty ? root : workspaceFileURL(root: root, path: folder)
            try Self.requireDirectory(directory)
            url = directory
            scopedRoot = scoped ? root : nil
        } catch {
            if scoped { root.stopAccessingSecurityScopedResource() }
            throw error
        }
    }

    private static func requireDirectory(_ directory: URL) throws {
        let attributes = try FileManager.default.attributesOfItem(atPath: directory.path)
        guard attributes[.type] as? FileAttributeType == .typeDirectory else {
            throw WorkspaceFileError.invalidPath
        }
    }

    deinit { scopedRoot?.stopAccessingSecurityScopedResource() }
}

enum PreviewRotation {
    case upright, right, down, left

    mutating func turnClockwise() {
        switch self {
        case .upright: self = .right
        case .right: self = .down
        case .down: self = .left
        case .left: self = .upright
        }
    }
}
