import XCTest
@testable import TolariaCore

final class FileSelectionTests: XCTestCase {
    func testOnePresentationCanOnlyDeliverOneResultIncludingCancellation() {
        var selection = DocumentPickerSession<String>()
        selection.open("Initial")
        XCTAssertTrue(selection.presented)
        selection.open("Later")
        selection.presented = false
        XCTAssertEqual(selection.finish(), "Initial")
        XCTAssertNil(selection.finish())
        selection.open("Next")
        selection.cancel()
        XCTAssertNil(selection.finish())
        XCTAssertFalse(selection.presented)
    }

    func testCancellingAPickerProducesNoFailureOrURL() {
        let errors: [Error] = [CancellationError(), CocoaError(.userCancelled), URLError(.cancelled)]
        for error in errors {
            XCTAssertEqual(FileSelection(.failure(error)), .cancelled)
        }
    }

    func testAccessDenialAndMalformedProviderResponsesAreNotSilentCancellation() {
        let denied = CocoaError(.fileReadNoPermission)
        XCTAssertEqual(FileSelection(.failure(denied)), .failed)
        let file = URL(filePath: "/tmp/example")
        XCTAssertEqual(FileSelection(.success([])), .failed)
        XCTAssertEqual(FileSelection(.success([file, file])), .failed)
        XCTAssertEqual(FileSelection(.success([file])), .selected(file))
        let remote = URL(string: "https://example.invalid/Folder")
        XCTAssertEqual(FileSelection(.success([remote].compactMap { $0 })), .failed)
    }

    func testAttachmentsOnlyCopyAfterValidatingTheOriginalDocument() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let library = try await fixture.store.start()
        let vault = try XCTUnwrap(library.active)
        let editor = UUID()
        let source = "🦋 Paris"
        let insertion = AttachmentInsertion(text: source, raw: false, range: NSRange(location: 3, length: 5))
        let request = AttachmentRequest(vault: vault, editor: editor, insertion: insertion)
        let file = fixture.home.appending(path: "Provider/Summary.txt")
        try fixture.write("Private memo", to: "Provider/Summary.txt")
        let folder = vault.root.appending(path: "attachments")
        let changes: [AttachmentRequest.Destination] = [
            .init(vault: vault, editor: UUID(), text: source, raw: false),
            .init(vault: nil, editor: editor, text: source, raw: false),
            .init(vault: vault, editor: editor, text: source, raw: true),
            .init(vault: vault, editor: editor, text: source + "!", raw: false)
        ]
        for change in changes {
            await expectVaultError { _ = try await request.copy(file, into: change) }
            XCTAssertFalse(FileManager.default.fileExists(atPath: folder.path))
        }
        let current = AttachmentRequest.Destination(vault: vault, editor: editor, text: source, raw: false)
        let copied = try await request.copy(file, into: current)
        XCTAssertTrue(copied.markup.contains(copied.path))
        let saved = try Data(contentsOf: vault.root.appending(path: copied.path))
        XCTAssertEqual(saved, Data("Private memo".utf8))
    }

    @MainActor
    func testConflictAfterCopyStillQueuesAndIndexesTheFileAndKeepsTheConflict() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let library = try await fixture.store.start()
        let vault = try XCTUnwrap(library.active)
        let disk = VaultDisk(root: vault.root, home: fixture.home)
        let editor = UUID()
        let insertion = AttachmentInsertion(text: "# Welcome", raw: false, range: NSRange(location: 9, length: 0))
        let request = AttachmentRequest(vault: vault, editor: editor, insertion: insertion)
        let current = AttachmentRequest.Destination(vault: vault, editor: editor, text: insertion.text, raw: false)
        try fixture.write("Private memo", to: "Provider/Summary.txt")
        let copied = try await request.copy(fixture.home.appending(path: "Provider/Summary.txt"), into: current)
        try await disk.write("Notes/Home.md", source: "External", expecting: insertion.text)
        var pending: [String] = []
        var files: [String] = []
        do {
            try await request.finish(copied, in: vault) { pending.append($0) } insert: { markup in
                XCTAssertEqual(pending, [copied.path])
                try await disk.write("Notes/Home.md", source: insertion.text + markup, expecting: insertion.text)
            } refresh: {
                files = try await disk.snapshot().files.map(\.path)
                throw CocoaError(.fileReadNoPermission)
            }
            XCTFail("Silently overwrote a conflicting note")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertTrue(files.contains(copied.path))
        XCTAssertEqual(pending, [copied.path])
        let currentNote = try Data(contentsOf: vault.root.appending(path: "Notes/Home.md"))
        XCTAssertEqual(currentNote, Data("External".utf8))
    }

    func testUnreadableCatalogAndInvalidFolderReportDifferentStages() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let wrong = fixture.home.appending(path: "NotAFolder")
        try fixture.write("Single file", to: "NotAFolder")
        do {
            _ = try await fixture.store.linkFolder(url: wrong)
            XCTFail("Accepted an invalid folder")
        } catch {
            XCTAssertEqual((error as? FolderOpenFailure)?.stage, .importFolder)
        }
        let corrupt = try VaultStorageFixture(self)
        try corrupt.write("From Files", to: "Provider/Planting.md")
        try corrupt.write("invalid", to: corrupt.catalog)
        do {
            _ = try await corrupt.store.linkFolder(url: corrupt.home.appending(path: "Provider"))
            XCTFail("Accepted a corrupt catalog")
        } catch {
            XCTAssertEqual((error as? FolderOpenFailure)?.stage, .catalog)
        }
    }
}
