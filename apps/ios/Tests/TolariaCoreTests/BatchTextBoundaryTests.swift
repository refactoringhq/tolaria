import XCTest
@testable import TolariaCore

final class BatchTextBoundaryTests: XCTestCase {
    func testReplayingInterruptedLinksRequiresTheOriginalVaultEvenWhenBytesMatch() throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Index.md", "[A](A.md)")
        var store = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        store.expectedRoot = try WorkspaceDirectoryIdentity(fixture.root)
        store.afterStage = { if $0 == .published { throw CocoaError(.fileWriteUnknown) } }
        XCTAssertThrowsError(try store.write("Index.md", content: "[A](New/A.md)"))
        let old = fixture.home.appending(path: "old")
        try FileManager.default.moveItem(at: fixture.root, to: old)
        try fixture.save("Index.md", "[A](A.md)")
        let reopened = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        XCTAssertThrowsError(try reopened.recover())
        XCTAssertEqual(try fixture.bytes("Index.md"), Data("[A](A.md)".utf8))
        try FileManager.default.moveItem(at: fixture.root, to: fixture.home.appending(path: "other"))
        try FileManager.default.moveItem(at: old, to: fixture.root)
        XCTAssertTrue(try reopened.recover())
        XCTAssertEqual(try fixture.bytes("Index.md"), Data("[A](New/A.md)".utf8))
    }
}
