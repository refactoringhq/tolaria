import XCTest
@testable import TolariaGit

final class MergedDocumentTests: XCTestCase {
    func testInvalidHeadersAreRejected() throws {
        for source in ["key: 1\nkey: 2", "key: [", "- wrong root", "nested: {a: 1, a: 2}"] {
            try rejects("---\n\(source)\n---\n", path: "note.md")
        }
        try rejects("---\nkey: 1\n", path: "note.md")
        try rejects("---\nx: " + String(repeating: "a", count: 262_144) + "\n---\n", path: "note.md")
    }

    func testHeaderAliasesAndWhitespaceFollowEditorSpelling() throws {
        let collisions = [
            ("archived", "_archived"), ("Favorite", "_favorite"), ("Favorite   Index", "_favorite_index"),
            ("Icon", "_icon"), ("Is A", "type"), ("sidebar_label", "_sidebar_label"),
            ("order", "_order"), ("Sort", "_sort"), ("Width", "_width"),
            ("Project   Status", "project_status"), ("  Color  ", "color")
        ]
        for (alias, canonical) in collisions {
            try rejects("---\n\"\(alias)\": first\n\(canonical): second\n---\n", path: "Note.md")
        }
        try rejects("---\n\"  \": blank\n---\n", path: "Note.md")
        try rejects("---\n[complex, key]: value\n---\n", path: "Note.md")
    }

    func testOnlyRootNoteFieldsUseEditorAliases() throws {
        let note = "---\nfavorite: true\ncustom: {favorite: one, _favorite: two, Status: three, status: four}\n---\n"
        XCTAssertNoThrow(try MergedDocument.note.validate(Data(note.utf8)))
        let view = "name: View\nStatus: one\nstatus: two\n"
        XCTAssertNoThrow(try MergedDocument.view.validate(Data(view.utf8)))
        let config = #"{"favorite":true,"_favorite":false}"#
        XCTAssertNoThrow(try MergedDocument.configuration.validate(Data(config.utf8)))
    }

    func testMinimalAndCustomHeadersAreAllowed() throws {
        let kind = try XCTUnwrap(MergedDocument(path: "note.MD"))
        for source in ["No header\n---\nBody", "\u{FEFF}---\r\ncustom: { list: [1, true] }\r\n---\r\nBody",
                       "---\n# empty\n---\n", "---\n---\n", "---\nkey: &a 1\nb: *a\n---\n"] {
            XCTAssertNoThrow(try kind.validate(Data(source.utf8)))
        }
    }

    func testAliasAndLengthLimitsAreEnforcedOnSynthesizedMetadata() throws {
        let repeated = Array(repeating: "*shared", count: 40).joined(separator: ", ")
        try rejects("---\nsource: &shared value\ncopies: [\(repeated)]\n---\n", path: "note.md")
        try rejects("---\nvalue: !unknown data\n---\n", path: "note.md")
        let kind = try XCTUnwrap(MergedDocument(path: "note.md"))
        let exact = "key: " + String(repeating: "a", count: 262_139)
        XCTAssertNoThrow(try kind.validate(Data("---\r\n\(exact)\r\n---\r\n".utf8)))
    }

    func testSavedViewValidatesFilterGroupsAndOperators() throws {
        try rejects("filters:\n  all: []\n  any: []\n", path: "views/nested/test.yaml")
        try rejects("filters:\n  all:\n    - field: type\n      op: unknown\n", path: "views/test.yml")
        try rejects("filters: {all: [{field: 2, op: equals}]}\n", path: "views/test.yaml")
        let view = try XCTUnwrap(MergedDocument(path: "VIEWS/test.YAML"))
        let source = "name: Test\nfilters:\n  all:\n    - field: type\n      op: equals\n      value: Essay\n"
        XCTAssertNoThrow(try view.validate(Data(source.utf8)))
        XCTAssertNoThrow(try view.validate(Data("name: Untitled\n".utf8)))
    }

    func testOnlyConfigurationObjectsAreAcceptedInConfigFolder() throws {
        for source in ["{\"x\":", "[]", "true", "{\"x\":true,}", "{\"x\":{\"a\":1,\"a\":2}}"] {
            try rejects(source, path: "config/settings.json")
        }
        let config = try XCTUnwrap(MergedDocument(path: "Config/More/settings.JSON"))
        let valid = #"{ "url": "https://example.invalid", "nested": [{ "x": "\"s:,}" }] }"#
        XCTAssertNoThrow(try config.validate(Data(valid.utf8)))
        XCTAssertNil(MergedDocument(path: "ordinary.json"))
        XCTAssertNil(MergedDocument(path: "other/views/legacy.yaml"))
    }

    private func rejects(_ text: String, path: String) throws {
        let kind = try XCTUnwrap(MergedDocument(path: path))
        XCTAssertThrowsError(try kind.validate(Data(text.utf8))) { error in
            XCTAssertEqual(error as? GitFailure, .unsupportedConflict)
        }
    }
}
