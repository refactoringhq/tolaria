import XCTest
@testable import TolariaCore

final class VaultFolderSafetyTests: XCTestCase {
    func testReservedFolderNamesCannotBeCreatedOrUsedAsMoveTargets() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Notes/Plan.md", "Keep")
        try fixture.save("Work/File.md", "Other")
        let catalog = try await snapshot(fixture)
        try reject(.createFolder(path: "node_modules"), in: catalog, record: fixture.home)
        try reject(.createFolder(path: "Work/NODE_MODULES"), in: catalog, record: fixture.home)
        #if canImport(UniformTypeIdentifiers)
        try reject(.createFolder(path: "Work/Sample.app"), in: catalog, record: fixture.home)
        #endif
        try reject(.move(from: "Notes", to: "Work/node_modules"), in: catalog, record: fixture.home)
        XCTAssertEqual(try fixture.bytes("Notes/Plan.md"), Data("Keep".utf8))
    }

    func testHiddenFileAndSkippedSubtreeStopBothFolderActions() async throws {
        for path in ["Notes/Child/.env", "Notes/node_modules/Cache.md"] {
            let fixture = try OperationFixture()
            defer { try? fixture.close() }
            try fixture.save(path, "Private")
            try fixture.save("Notes/Child/Plan.md", "Keep")
            let catalog = try await snapshot(fixture)
            XCTAssertFalse(catalog.paths.contains(path))
            try rejectFolderActions(in: catalog, record: fixture.home)
            XCTAssertEqual(try fixture.bytes(path), Data("Private".utf8))
        }
    }

    func testNewChildOrMissingFileAfterCatalogCheckInvalidatesScope() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Notes/Child/Plan.md", "Keep")
        let catalog = try await snapshot(fixture)
        try fixture.save("Notes/Child/More.md", "Later")
        try rejectFolderActions(in: catalog, record: fixture.home)
        try FileManager.default.removeItem(at: fixture.root.appending(path: "Notes/Child/More.md"))
        try FileManager.default.removeItem(at: fixture.root.appending(path: "Notes/Child/Plan.md"))
        try rejectFolderActions(in: catalog, record: fixture.home)
    }

    func testSymlinkToAnUnrelatedFolderIsNeverTreatedAsAnIndexedChild() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Notes/Child/Plan.md", "Keep")
        let catalog = try await snapshot(fixture)
        let child = fixture.root.appending(path: "Notes/Child")
        let outside = fixture.home.appending(path: "Outside")
        try FileManager.default.moveItem(at: child, to: outside)
        try FileManager.default.createSymbolicLink(at: child, withDestinationURL: outside)
        try rejectFolderActions(in: catalog, record: fixture.home)
        XCTAssertEqual(try Data(contentsOf: outside.appending(path: "Plan.md")), Data("Keep".utf8))
    }

    func testOnlyTheSelectedSubtreeMattersAndReservedNameIsAllowedForFiles() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Notes/Child/Clip.png", Data([0, 255]))
        try fixture.save("Notes private/.env", "Private")
        try FileManager.default.createDirectory(at: fixture.root.appending(path: "Notes/Empty"),
                                                withIntermediateDirectories: false)
        let catalog = try await snapshot(fixture)
        let move = VaultOperation.move(from: "Notes", to: "Archive")
        let plan = try VaultOperationPlan(action: move, catalog: catalog, record: fixture.home)
        XCTAssertEqual(plan.moved["Notes/Child/Clip.png"], "Archive/Child/Clip.png")
        XCTAssertEqual(plan.moved["Notes/Empty"], "Archive/Empty")
        let rename = VaultOperation.move(from: "Notes/Child/Clip.png", to: "node_modules")
        let file = try VaultOperationPlan(action: rename, catalog: catalog, record: fixture.home)
        XCTAssertEqual(file.moved["Notes/Child/Clip.png"], "node_modules")
    }

    private func snapshot(_ fixture: OperationFixture) async throws -> VaultOperationCatalog {
        let snapshot = try await fixture.disk.snapshot()
        return try VaultOperationCatalog(snapshot, root: fixture.root, alias: nil)
    }

    private func rejectFolderActions(in catalog: VaultOperationCatalog, record: URL) throws {
        try reject(.move(from: "Notes", to: "Archive"), in: catalog, record: record)
        try reject(.delete(path: "Notes"), in: catalog, record: record)
    }

    private func reject(_ action: VaultOperation, in catalog: VaultOperationCatalog, record: URL) throws {
        do {
            _ = try VaultOperationPlan(action: action, catalog: catalog, record: record)
            XCTFail("Accepted an unsafe folder operation")
        } catch WorkspaceFileError.invalidPath, WorkspaceFileError.externalChange, WorkspaceFileError.symbolicLink {}
    }
}
