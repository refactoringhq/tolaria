import Foundation
import XCTest
@testable import TolariaWorkspaceFiles

final class LinkedWorkspaceSafetyTests: XCTestCase {
  func testOnlyCurrentOrNonCloudFilesCanReconcile() {
    XCTAssertFalse(linkedWorkspaceRequiresDownload(nil))
    XCTAssertFalse(linkedWorkspaceRequiresDownload(.current))
    XCTAssertTrue(linkedWorkspaceRequiresDownload(.notDownloaded))
    XCTAssertTrue(linkedWorkspaceRequiresDownload(.downloaded))
  }

  func testCloudPlaceholderTriggersDownloadsWithoutDeletingCachedNote() throws {
    try withDisposableWorkspace { root in
      let fixture = try LinkedWorkspaceFixture(root: root)
      try fixture.write("note.md", "original", in: fixture.source)
      try fixture.write("second.md", "other", in: fixture.source)
      var requested: [String] = []
      let session = LinkedWorkspaceSession(
        cache: fixture.cache,
        stateFile: fixture.state,
        requestDownload: { requested.append($0.lastPathComponent) }
      )
      try session.connect(source: fixture.source)
      let baseline = try Data(contentsOf: fixture.state)
      let firstPlaceholder = fixture.source.appendingPathComponent(".note.md.icloud")
      let secondPlaceholder = fixture.source.appendingPathComponent(".second.md.icloud")
      try FileManager.default.moveItem(at: fixture.source.appendingPathComponent("note.md"), to: firstPlaceholder)
      try FileManager.default.moveItem(at: fixture.source.appendingPathComponent("second.md"), to: secondPlaceholder)
      XCTAssertThrowsError(try session.sync()) { error in
        XCTAssertEqual(error as? WorkspaceFileError, .coordinationFailed)
      }
      XCTAssertEqual(Set(requested), [".note.md.icloud", ".second.md.icloud"])
      XCTAssertEqual(try fixture.read("note.md", in: fixture.cache), "original")
      XCTAssertEqual(try Data(contentsOf: fixture.state), baseline)
      let leaked = fixture.cache.appendingPathComponent(".note.md.icloud").path
      XCTAssertFalse(FileManager.default.fileExists(atPath: leaked))
    }
  }

  func testDeletingFolderWithDSStoreSucceedsAndIgnoredSubtreeAvoidsEmptyConflict() throws {
    try withDisposableWorkspace { root in
      let fixture = try LinkedWorkspaceFixture(root: root)
      try fixture.write("Drafts/note.md", "original", in: fixture.source)
      try fixture.write("Drafts/.DS_Store", "finder-meta", in: fixture.source)
      try fixture.write("Repo/note.md", "tracked", in: fixture.source)
      try fixture.write("Repo/.git/HEAD", "ref: refs/heads/main\n", in: fixture.source)
      let session = LinkedWorkspaceSession(cache: fixture.cache, stateFile: fixture.state)
      try session.connect(source: fixture.source)

      try FileManager.default.removeItem(at: fixture.cache.appendingPathComponent("Drafts"))
      XCTAssertFalse(try session.sync())
      XCTAssertFalse(FileManager.default.fileExists(atPath: fixture.source.appendingPathComponent("Drafts").path))

      try FileManager.default.removeItem(at: fixture.cache.appendingPathComponent("Repo"))
      XCTAssertThrowsError(try session.sync()) { error in
        XCTAssertEqual(error as? WorkspaceFileError, .externalChange)
      }
      XCTAssertEqual(try fixture.read("Repo/note.md", in: fixture.source), "tracked")
      XCTAssertEqual(try fixture.read("Repo/.git/HEAD", in: fixture.source), "ref: refs/heads/main\n")
    }
  }

  func testConflictRequestsEditorRefreshWithoutOverwritingEitherSide() throws {
    try withDisposableWorkspace { root in
      let fixture = try LinkedWorkspaceFixture(root: root)
      let cache = root.appendingPathComponent("Documents/linked")
      let store = LinkedWorkspaceStore(home: root)
      try fixture.write("note.md", "original", in: fixture.source)
      _ = try store.connect(source: fixture.source, cache: cache)
      try fixture.write("note.md", "local edit", in: cache)
      try fixture.write("note.md", "external edit", in: fixture.source)
      let result = try store.sync(cache.absoluteString)
      XCTAssertEqual(result["conflict"], true)
      XCTAssertEqual(result["changed"], true)
      XCTAssertEqual(try fixture.read("note.md", in: cache), "local edit")
      XCTAssertEqual(try fixture.read("note.md", in: fixture.source), "external edit")
    }
  }

  func testSymlinkIsRejectedWithoutFollowingIt() throws {
    try withDisposableWorkspace { root in
      let fixture = try LinkedWorkspaceFixture(root: root)
      try fixture.write("outside.md", "private", in: root)
      let link = fixture.source.appendingPathComponent("link.md")
      let outside = root.appendingPathComponent("outside.md")
      try FileManager.default.createSymbolicLink(at: link, withDestinationURL: outside)
      let session = LinkedWorkspaceSession(cache: fixture.cache, stateFile: fixture.state)
      XCTAssertThrowsError(try session.connect(source: fixture.source))
      XCTAssertFalse(FileManager.default.fileExists(atPath: fixture.state.path))
      XCTAssertEqual(try fixture.read("outside.md", in: root), "private")
    }
  }

  func testNestedCacheIsRejected() throws {
    try withDisposableWorkspace { root in
      let fixture = try LinkedWorkspaceFixture(root: root)
      let nested = fixture.source.appendingPathComponent("cache")
      let session = LinkedWorkspaceSession(cache: nested, stateFile: fixture.state)
      XCTAssertThrowsError(try session.connect(source: fixture.source))
      XCTAssertFalse(FileManager.default.fileExists(atPath: nested.path))
    }
  }

  func testEqualConcurrentEditConvergesAndBinaryWriteBackPreservesBytes() throws {
    try withDisposableWorkspace { root in
      let fixture = try LinkedWorkspaceFixture(root: root)
      try fixture.write("note.md", "original", in: fixture.source)
      let session = LinkedWorkspaceSession(cache: fixture.cache, stateFile: fixture.state)
      try session.connect(source: fixture.source)
      try fixture.write("note.md", "same edit", in: fixture.source)
      try fixture.write("note.md", "same edit", in: fixture.cache)
      let bytes = Data([255, 0, 254, 1, 253])
      try bytes.write(to: fixture.cache.appendingPathComponent("image.png"))
      XCTAssertFalse(try session.sync())
      XCTAssertEqual(try Data(contentsOf: fixture.source.appendingPathComponent("image.png")), bytes)
      XCTAssertFalse(try session.sync())
    }
  }
}
