import XCTest
@testable import TolariaCore

final class PaletteColumnsTests: XCTestCase {
    func testEachBuiltInCollectionOffersOnlyItsOwnColumns() throws {
        let inbox = try XCTUnwrap(PaletteColumns(scope: .inbox))
        let all = try XCTUnwrap(PaletteColumns(scope: .all))
        XCTAssertEqual(inbox.id, .inbox)
        XCTAssertEqual(all.id, .all)
        XCTAssertEqual(inbox.title { $0 }, "noteList.properties.customizeInboxColumns")
        XCTAssertEqual(all.title { $0 }, "noteList.properties.customizeAllColumns")
    }

    func testViewUsesItsExactFileEvenWhenAnotherViewHasTheSameName() throws {
        let view = try SavedView(path: "views/x.yml", source: "name: Café")
        for key in [view.name, view.path] {
            let item = try XCTUnwrap(PaletteColumns(scope: .view(key), view: view))
            XCTAssertEqual(item.id, .view(view.path))
            let title = item.title { key in
                XCTAssertEqual(key, "noteList.properties.customizeViewColumns")
                return "Customize {name} columns"
            }
            XCTAssertEqual(title, "Customize Café columns")
            guard case .view(let selected) = item else { return XCTFail("Expected saved view") }
            XCTAssertEqual(selected.source, view.source)
        }
        XCTAssertNil(PaletteColumns(scope: .view("views/stale.yml"), view: view))
    }

    func testInferredTypesCanCustomizeTheSameDraftAsTheTypeEditor() throws {
        let section = TypeSection(name: "Essay", definition: nil)
        let item = try XCTUnwrap(PaletteColumns(scope: .type("Essay"), type: section))
        XCTAssertEqual(item.title { $0 }, "noteList.properties.customizeColumns")
        XCTAssertEqual(item.id, .type("Essay"))
        guard case .type(let selected) = item else { return XCTFail("Expected Type") }
        XCTAssertEqual(selected.draft, section.draft)
    }

    func testSearchUsesGenericTranslationAndCollectionLabelEvenWhenWordsAreNotSeparated() throws {
        let translations = ["noteList.properties.customizeColumns": "自定义列",
                            "noteList.properties.customizeInboxColumns": "自定义收件箱列",
                            "noteList.properties.customizeViewColumns": "自定义{name}列"]
        func text(_ key: String) -> String { translations[key] ?? key }
        let view = try SavedView(path: "views/x.yml", source: "name: 草稿")
        let section = TypeSection(name: "Essay", definition: nil)
        for item in [PaletteColumns.inbox, .view(view), .type(section)] {
            let entry = PaletteEntry(item.title(text), group: "View", keywords: item.keywords(text))
            for term in ["自定义列", "columns", "chips", "properties", "note list"] {
                XCTAssertEqual(PaletteEntry.ranked([entry], for: term), [0], term)
            }
        }
        let type = PaletteColumns.type(section)
        let entry = PaletteEntry(type.title(text), group: "View", keywords: type.keywords(text))
        XCTAssertEqual(PaletteEntry.ranked([entry], for: section.label), [0])
    }

    func testOtherCollectionsAndMissingTargetsHaveNoColumnsCommand() {
        let scopes: [CollectionScope] = [.archive, .folder("drafts"), .neighborhood("note.md"),
                                         .type("missing"), .view("missing")]
        for scope in scopes { XCTAssertNil(PaletteColumns(scope: scope)) }
    }
}
