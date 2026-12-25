import Foundation
import XCTest
@testable import TolariaCore

struct VaultStorageFixture {
    let home = FileManager.default.temporaryDirectory
        .appendingPathComponent(UUID().uuidString, isDirectory: true)
        .standardizedFileURL

    var starter: URL { home.appendingPathComponent("Bundle") }
    var store: VaultStore { VaultStore(home: home, starter: starter) }
    var catalog: String { "Documents/.tolaria-mobile-config/git-vaults.json" }
    var root: URL { home.appendingPathComponent("Documents/Local Vaults/desk") }
    var disk: VaultDisk { VaultDisk(root: root, home: home) }

    init(_ test: XCTestCase) throws {
        let directory = home
        try FileManager.default.createDirectory(at: home, withIntermediateDirectories: true)
        test.addTeardownBlock { try FileManager.default.removeItem(at: directory) }
    }

    func write(_ value: String, to path: String) throws {
        let target = home.appendingPathComponent(path)
        let parent = target.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
        try Data(value.utf8).write(to: target)
    }

    func seed() throws {
        let bytes = Data([137, 80, 78, 71, 0, 255])
        let source = "# Welcome"
        let manifest = """
        {"label":"Getting Started","revision":"\(String(repeating: "a", count: 40))","files":[
        {"path":"Notes/Home.md","sha256":"\(textRecoveryDigest(Data(source.utf8)))","text":"# Welcome"},
        {"path":"Media/icon.png","sha256":"\(textRecoveryDigest(bytes))","asset":"images/pic.png"}
        ]}
        """
        try write(manifest, to: "Bundle/manifest.json")
        try write("", to: "Bundle/images/pic.png")
        try bytes.write(to: starter.appendingPathComponent("images/pic.png"))
    }
}

func expectVaultError(
    file: StaticString = #filePath,
    line: UInt = #line,
    action: () async throws -> Void
) async {
    do {
        try await action()
        XCTFail("Expected vault operation to fail", file: file, line: line)
    } catch {
        XCTAssertFalse(error is CancellationError, file: file, line: line)
    }
}
