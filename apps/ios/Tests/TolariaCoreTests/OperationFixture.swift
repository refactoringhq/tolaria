import Foundation
@testable import TolariaCore

struct OperationFixture {
    let home: URL
    let root: URL
    let disk: VaultDisk
    let operations: VaultOperations

    init() throws {
        home = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString).standardizedFileURL
        root = home.appending(path: "Documents/Local Vaults/Fixture")
        disk = VaultDisk(root: root, home: home)
        operations = VaultOperations(root: root, home: home, alias: "Lab")
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    }

    func close() throws {
        try FileManager.default.removeItem(at: home)
    }

    func save(_ path: String, _ source: String) throws {
        try save(path, Data(source.utf8))
    }

    func save(_ path: String, _ bytes: Data) throws {
        let file = root.appending(path: path)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try bytes.write(to: file)
    }

    func bytes(_ path: String) throws -> Data {
        try Data(contentsOf: root.appending(path: path))
    }

    func exists(_ path: String) -> Bool {
        FileManager.default.fileExists(atPath: root.appending(path: path).path)
    }

    @discardableResult
    func run(_ action: VaultOperation) async throws -> VaultChange {
        try await operations.perform(action, expecting: disk.snapshot())
    }
}
