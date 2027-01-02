import XCTest
@testable import TolariaCore

final class NoteExportTests: XCTestCase {
    func testPreviewOnlySharesTheExactVersionStillOnDisk() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let source = "\u{FEFF}---\r\nprivate: example\r\n---\r\n# Café"
        let note = Note(path: "Plan.md", source: source, modified: .distantPast)
        try fixture.save(note.path, source)
        let copy = try await NoteExport.checkedMarkdown(note, on: fixture.disk)
        XCTAssertEqual(copy.bytes, Data(source.utf8))
        for replacement in ["# Public copy", source.decomposedStringWithCanonicalMapping] {
            try fixture.save(note.path, replacement)
            do {
                _ = try await NoteExport.checkedMarkdown(note, on: fixture.disk)
                XCTFail("An outdated preview must not share removed content")
            } catch WorkspaceFileError.externalChange {}
            XCTAssertEqual(try fixture.bytes(note.path), Data(replacement.utf8))
        }
    }

    func testFilesReflectCurrentDraftAndExcludeMetadataOnlyFromPDF() {
        let source = "\u{FEFF}---\r\ntype: Essay\r\n---\r\n# Research Plan\r\nNow **writing**"
        let pdf = NoteExport(path: "Projects/Research Plan.md", source: source, format: .pdf)
        let markdown = NoteExport(path: pdf.path, source: source, format: .markdown)
        XCTAssertEqual(pdf.filename, "Research Plan.pdf")
        XCTAssertEqual(markdown.filename, "Research Plan.md")
        XCTAssertEqual(pdf.title, "Research Plan")
        XCTAssertTrue(pdf.body.contains("Now **writing**"))
        XCTAssertFalse(pdf.body.contains("type: Essay"))
        XCTAssertEqual(markdown.bytes, Data(source.utf8))
    }

    func testExportSanitizesPathAndLimitsFilenameBytes() {
        let pdf = NoteExport(path: "Projects/Plan*?:  Report.MARKDOWN", source: "Hello", format: .pdf)
        XCTAssertEqual(pdf.filename, "Plan Report.pdf")
        let empty = NoteExport(path: "Projects/*?.md", source: "", format: .pdf)
        XCTAssertEqual(empty.filename, "note.pdf")
        let long = NoteExport(path: String(repeating: "📔", count: 160) + ".md", source: "", format: .markdown)
        XCTAssertLessThan(long.filename.utf8.count, 255)
        XCTAssertTrue(long.filename.hasSuffix(".md"))
    }

    func testUnclosedFrontmatterDoesNotLeakIntoPDF() {
        let source = "---\nprivate: sensitive\n# draft"
        let pdf = NoteExport(path: "note.md", source: source, format: .pdf)
        XCTAssertThrowsError(try pdf.render())
        XCTAssertEqual(pdf.bytes, Data(source.utf8))
    }
}
