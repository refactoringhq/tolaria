import Foundation

/// A rename stays in the source directory. The operation rechecks the live inventory on disk.
struct NoteFilename {
    enum Status: Equatable {
        case invalid
        case collision
        case same
        case rename(String)

        var destination: String? {
            guard case .rename(let path) = self else { return nil }
            return path
        }
    }

    let path: String
    private let occupied: Set<String>
    var value: String
    var status: Status { validate(value) }

    init(_ path: String, occupied paths: [String]) {
        self.path = path
        occupied = Set(paths.filter { $0.isMarkdownPath && $0 != path }.map { $0.stem.lowercased() })
        value = (path as NSString).lastPathComponent
    }

    func fromTitle(_ title: String) -> Status {
        validate(CreationPaths.slug(title))
    }

    func validate(_ input: String) -> Status {
        let name = input.trimmingCharacters(in: .whitespaces)
        let stem = name.stem
        let suffix = name.markdownSuffix?.lowercased() ?? path.markdownSuffix ?? ".md"
        guard !stem.isEmpty, (stem + suffix).utf8.count <= 255,
              VaultOperationCatalog.validName(stem) else { return .invalid }
        let folder = (path as NSString).deletingLastPathComponent
        let destination = (folder.isEmpty ? "" : folder + "/") + stem + suffix
        let key = destination.lowercased()
        if path.lowercased() == key { return .same }
        return occupied.contains(key.stem) ? .collision : .rename(destination)
    }
}
