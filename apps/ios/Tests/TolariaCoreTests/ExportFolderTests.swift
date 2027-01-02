import XCTest
@testable import TolariaCore

final class ExportFolderTests: XCTestCase {
    func testRememberedDirectoryIsOnlyAStartingLocationAndMissingFoldersFallBack() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: directory) }
        let bookmark = try ExportFolderAccess.bookmark(for: directory)
        let url = try XCTUnwrap(ExportFolderAccess(bookmark)?.url)
        XCTAssertEqual(url.resolvingSymlinksInPath().path, directory.resolvingSymlinksInPath().path)
        XCTAssertTrue(try FileManager.default.contentsOfDirectory(atPath: directory.path).isEmpty)
        try FileManager.default.removeItem(at: directory)
        XCTAssertNil(ExportFolderAccess(bookmark))
    }

    func testDeclinesNonDirectoryMissingAndInvalidBookmarks() throws {
        XCTAssertNil(ExportFolderAccess(Data()))
        XCTAssertNil(ExportFolderAccess(Data("invalid".utf8)))
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try Data().write(to: url)
        defer { try? FileManager.default.removeItem(at: url) }
        XCTAssertThrowsError(try ExportFolderAccess.bookmark(for: url))
        XCTAssertNil(ExportFolderAccess(try url.bookmarkData(options: .minimalBookmark)))
    }
}
