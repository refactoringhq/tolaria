import Foundation
import XCTest
@testable import TolariaWorkspaceFiles

final class LinkedBookmarkTests: XCTestCase {
  func testProviderReplacementDuringFirstConnectionCreatesNoCopyOrBookmark() throws {
    try withDisposableWorkspace { root in
      let fixture = try LinkedWorkspaceFixture(root: root)
      try fixture.write("note.md", "external", in: fixture.source)
      let session = LinkedWorkspaceSession(cache: fixture.cache, stateFile: fixture.state)
      let presenter = ReplacingFolder(fixture.source)
      NSFileCoordinator.addFilePresenter(presenter)
      defer { NSFileCoordinator.removeFilePresenter(presenter) }

      XCTAssertThrowsError(try session.connect(source: fixture.source)) { error in
        XCTAssertEqual(error as? WorkspaceFileError, .externalChange)
      }
      XCTAssertFalse(session.isLinked)
      XCTAssertFalse(FileManager.default.fileExists(atPath: fixture.cache.path))
      XCTAssertEqual(try fixture.read("note.md", in: presenter.moved), "external")
    }
  }

  func testProviderSwappingTheFolderDuringCoordinationDoesNotReceiveLocalEdits() throws {
    try withDisposableWorkspace { root in
      let fixture = try LinkedWorkspaceFixture(root: root)
      let session = LinkedWorkspaceSession(cache: fixture.cache, stateFile: fixture.state)
      try session.connect(source: fixture.source)
      try fixture.write("draft.md", "local", in: fixture.cache)
      let original = try Data(contentsOf: fixture.state)
      let presenter = ReplacingFolder(fixture.source)
      NSFileCoordinator.addFilePresenter(presenter)
      defer { NSFileCoordinator.removeFilePresenter(presenter) }

      XCTAssertThrowsError(try session.sync()) { error in
        XCTAssertEqual(error as? WorkspaceFileError, .externalChange)
      }
      let manager = FileManager.default
      XCTAssertTrue(manager.fileExists(atPath: presenter.moved.path))
      XCTAssertEqual(try manager.contentsOfDirectory(atPath: fixture.source.path), [])
      XCTAssertEqual(try manager.contentsOfDirectory(atPath: presenter.moved.path), [])
      XCTAssertEqual(try Data(contentsOf: fixture.state), original)
      XCTAssertEqual(try fixture.read("draft.md", in: fixture.cache), "local")
    }
  }

  func testRenamedFolderKeepsItsRenewedBookmarkThroughConflictAndReopen() throws {
    try withDisposableWorkspace { root in
      let fixture = try LinkedWorkspaceFixture(root: root)
      try fixture.write("note.md", "original", in: fixture.source)
      let session = LinkedWorkspaceSession(cache: fixture.cache, stateFile: fixture.state)
      try session.connect(source: fixture.source)
      let original = try readState(fixture)
      let renamed = root.appendingPathComponent("renamed", isDirectory: true)
      try FileManager.default.moveItem(at: fixture.source, to: renamed)
      try checkBookmark(original, folder: renamed, stale: true)
      try fixture.write("note.md", "external", in: renamed)
      try fixture.write("note.md", "local", in: fixture.cache)

      XCTAssertThrowsError(try session.sync()) { error in
        XCTAssertEqual(error as? LinkedWorkspaceError, .conflict)
      }
      let renewed = try readState(fixture)
      try checkBookmark(renewed, folder: renamed, stale: false)
      XCTAssertEqual(renewed.baseline, original.baseline)
      XCTAssertEqual(try fixture.read("note.md", in: fixture.cache), "local")
      XCTAssertEqual(try fixture.read("note.md", in: renamed), "external")

      let reopened = LinkedWorkspaceSession(cache: fixture.cache, stateFile: fixture.state)
      let review = try reopened.reviewConflicts()
      XCTAssertEqual(try readState(fixture).bookmark, renewed.bookmark)
      try reopened.resolveConflicts(review, choices: ["note.md": "both"])
      XCTAssertFalse(try reopened.sync())
      for folder in [fixture.cache, renamed] {
        XCTAssertEqual(try fixture.read("note.md", in: folder), "local")
        XCTAssertEqual(try fixture.read("note (conflict 1).md", in: folder), "external")
      }
      XCTAssertFalse(FileManager.default.fileExists(atPath: fixture.source.path))
    }
  }

  private func readState(_ fixture: LinkedWorkspaceFixture) throws -> LinkedWorkspaceState {
    try JSONDecoder().decode(LinkedWorkspaceState.self, from: Data(contentsOf: fixture.state))
  }

  private func checkBookmark(_ state: LinkedWorkspaceState, folder: URL, stale expected: Bool) throws {
    var stale = false
    let url = try URL(resolvingBookmarkData: state.bookmark, options: .withoutUI, bookmarkDataIsStale: &stale)
    XCTAssertEqual(stale, expected)
    XCTAssertEqual(url.resolvingSymlinksInPath().path, folder.resolvingSymlinksInPath().path)
  }
}

/// Simulate a provider replacing the directory just as the writer acquires it.
private final class ReplacingFolder: NSObject, NSFilePresenter {
  let source: URL
  let moved: URL
  let presentedItemOperationQueue = OperationQueue()
  var presentedItemURL: URL? { source }

  init(_ source: URL) {
    self.source = source
    self.moved = source.deletingLastPathComponent().appendingPathComponent("moved")
  }

  func relinquishPresentedItem(toWriter writer: @escaping ((() -> Void)?) -> Void) {
    do {
      try FileManager.default.moveItem(at: source, to: moved)
      try FileManager.default.createDirectory(at: source, withIntermediateDirectories: false)
    } catch {
      XCTFail("Could not stage a provider replacement: \(error)")
    }
    writer(nil)
  }
}
