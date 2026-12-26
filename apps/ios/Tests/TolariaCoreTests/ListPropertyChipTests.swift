import XCTest
@testable import TolariaCore

final class ListPropertyChipTests: XCTestCase {
    func testOrderedTypesStatusesRelationshipsTagsAndModes() throws {
        let header = """
        type: "[[Person]]"
        status: Shipped
        tags: [Design, Mobile]
        belongs-to: "[[Roadmap|Project]]"
        has_part: ["[[Milestone]]"]
        Website: tolaria.app/docs
        Priority: High
        Areas: [First, Second]
        Published: false
        Unset: ""
        """
        let candidate = note(header)
        let project = Note(path: "Roadmap.md", source: "# Plan", modified: Date())
        let source = #"{"propertyDisplayModes":{"Website":"url","Priority":"status"}}"#
        let prefs = try VaultListPreferences(source: source)
        let library = Library(notes: [candidate, project])
        let keys = ["is_a", "status", "tags", "belongs_to", "has", "has_part", "Website", "Priority",
                    "Published", "Areas", "missing", "Unset"]
        let chips = prefs.chips(for: candidate, keys: keys, library: library)
        XCTAssertEqual(chips.map(\.label), [
            "Person", "Shipped", "Design", "Mobile", "Plan", "Milestone", "tolaria.app", "High",
            "false", "First", "Second"
        ])
        XCTAssertEqual(chips[1].tone, "green")
        XCTAssertEqual(chips[6].tone, "blue")
        XCTAssertEqual(chips[7].tone, "orange")
    }

    func testURLDatesLongLabelsAndTypeFallback() throws {
        let candidate = note("""
        type: Person
        Due Date: "2026-06-14"
        URL: https://tolaria.app/docs
        Description: "12345678901234567890123456789012345678901234567890"
        """)
        let person = Note(path: "Person.md", source: """
        ---
        type: Type
        _list_properties_display: ["Due Date", "URL", "Description"]
        ---
        # Person
        """, modified: Date())
        let definitions = ["person": try XCTUnwrap(TypeDefinition(person))]
        let prefs = VaultListPreferences()
        let library = Library(notes: [candidate])
        let chips = prefs.chips(for: candidate, keys: [], library: library, definitions: definitions)
        let date = try XCTUnwrap(InspectorDate.parse("2026-06-14"))
        XCTAssertEqual(chips.map(\.label), [
            date.formatted(.dateTime.month(.wide).day().year()), "tolaria.app",
            "1234567890123456789012345678901234567..."
        ])
        let explicit = prefs.chips(for: candidate, keys: ["type"], library: library, definitions: definitions)
        XCTAssertEqual(explicit.map(\.label), ["Person"])
    }

    private func note(_ yaml: String) -> Note {
        Note(path: "Card.md", source: "---\n\(yaml)\n---\n# Card", modified: Date())
    }
}
