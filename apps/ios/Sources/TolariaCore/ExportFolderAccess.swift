import Foundation

/// A temporary grant for the starting directory of the system save dialog.
final class ExportFolderAccess: Sendable {
    static let key = "tolaria.files.exportDirectoryBookmark"

    let url: URL
    private let scoped: Bool

    static func bookmark(for directory: URL) throws -> Data {
        guard directory.isFileURL else { throw CocoaError(.fileReadUnsupportedScheme) }
        let started = directory.startAccessingSecurityScopedResource()
        defer { if started { directory.stopAccessingSecurityScopedResource() } }
        guard isDirectory(directory) else { throw CocoaError(.fileReadUnknown) }
        return try directory.bookmarkData(options: .minimalBookmark)
    }

    init?(_ bookmark: Data) {
        guard !bookmark.isEmpty else { return nil }
        var stale = false
        guard let directory = try? URL(resolvingBookmarkData: bookmark, options: .withoutUI,
                                       bookmarkDataIsStale: &stale), !stale, directory.isFileURL else { return nil }
        let started = directory.startAccessingSecurityScopedResource()
        guard Self.isDirectory(directory) else {
            if started { directory.stopAccessingSecurityScopedResource() }
            return nil
        }
        url = directory
        scoped = started
    }

    deinit {
        if scoped { url.stopAccessingSecurityScopedResource() }
    }

    private static func isDirectory(_ url: URL) -> Bool {
        (try? url.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true
    }
}
