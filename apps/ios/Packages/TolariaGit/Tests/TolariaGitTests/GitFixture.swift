#if os(macOS)
import Foundation
@testable import TolariaGit

struct GitFixture {
    let base: URL
    let origin: URL
    let root: URL
    let other: URL
    let client: GitClient
    let author = GitAuthor(name: "Writer", email: "writer@example.invalid")

    init() throws {
        base = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        origin = base.appending(path: "origin.git")
        root = base.appending(path: "phone")
        other = base.appending(path: "desktop")
        client = GitClient(localRemote: origin)
        try FileManager.default.createDirectory(at: other, withIntermediateDirectories: true)
        try run(["init", "-b", "main"])
        try run(["config", "user.name", "Reviewer"])
        try run(["config", "user.email", "reviewer@example.invalid"])
        try changeRemote("Original")
        try changeRemote("Second version")
        try run(["clone", "--bare", ".", origin.path])
        try run(["remote", "add", "origin", origin.path])
    }

    func close() throws {
        try FileManager.default.removeItem(at: base)
    }

    func clone() async throws {
        try await client.clone(remote: origin, to: root)
    }

    func sync(_ resolution: GitResolution? = nil) async throws -> GitSync {
        try await client.sync(at: root, remote: origin, author: author, resolution: resolution)
    }

    func commit() async throws -> String {
        try await client.commit(at: root, message: "Local update", author: author)
    }

    func changeRemote(_ source: String, path: String = "Note.md") throws {
        try save(source, at: other.appending(path: path))
        try run(["add", "--", path])
        try run(["commit", "-m", "External update"])
        if FileManager.default.fileExists(atPath: origin.path) {
            try run(["push", "origin", "main"])
        }
    }

    func save(_ source: String, at url: URL? = nil) throws {
        try source.write(to: url ?? root.appending(path: "Note.md"), atomically: true, encoding: .utf8)
    }

    func read(_ path: String = "Note.md") throws -> String {
        try String(contentsOf: root.appending(path: path), encoding: .utf8)
    }

    @discardableResult
    func run(_ arguments: [String], in directory: URL? = nil) throws -> String {
        let task = Process()
        let pipe = Pipe()
        task.executableURL = URL(fileURLWithPath: "/usr/bin/git")
        task.arguments = ["-c", "core.hooksPath=/dev/null"] + arguments
        task.currentDirectoryURL = directory ?? other
        task.environment = ["GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1"]
        task.standardOutput = pipe
        try task.run()
        let output = pipe.fileHandleForReading.readDataToEndOfFile()
        task.waitUntilExit()
        guard task.terminationStatus == 0 else { throw CocoaError(.fileWriteUnknown) }
        guard let result = String(data: output, encoding: .utf8) else { throw CocoaError(.fileReadCorruptFile) }
        return result.trimmingCharacters(in: .newlines)
    }
}
#endif
