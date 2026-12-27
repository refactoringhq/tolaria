import Foundation

/// A pending draft without a matching write receipt has no authority over the
/// original file. Recovery reuses one protected name even after another crash.
enum DraftRescue {
    @discardableResult
    static func restore(_ bytes: Data, token: UUID, root: URL, directory: URL) throws -> String {
        let name = "recovered-" + token.uuidString.lowercased() + ".md"
        let files = CoordinatedWorkspaceFile(root: root)
        let url = try workspaceFileURL(root: root, path: name)
        let exists = FileManager.default.fileExists(atPath: url.path)
        if exists {
            guard try files.read(name).data == bytes else { throw WorkspaceFileError.externalChange }
        }
        try VaultUploadProtection(directory: directory).remember([name])
        if !exists {
            try files.write(name, data: bytes, expectedRevision: nil)
        }
        guard try files.read(name).data == bytes else { throw WorkspaceFileError.externalChange }
        return name
    }
}
