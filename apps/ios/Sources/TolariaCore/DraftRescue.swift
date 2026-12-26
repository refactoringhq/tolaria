import Foundation

/// A pending draft without a matching write receipt has no authority over the
/// original file. Recovery reuses one protected name even after another crash.
enum DraftRescue {
    @discardableResult
    static func restore(_ bytes: Data, token: UUID, root: URL, directory: URL) throws -> String {
        let name = "recovered-" + token.uuidString.lowercased() + ".md"
        let files = CoordinatedWorkspaceFile(root: root)
        let url = try workspaceFileURL(root: root, path: name)
        try VaultUploadProtection(directory: directory).remember([name])
        if !FileManager.default.fileExists(atPath: url.path) {
            try files.write(name, data: bytes, expectedRevision: nil)
        }
        guard try files.read(name).data == bytes else { throw WorkspaceFileError.externalChange }
        return name
    }
}
