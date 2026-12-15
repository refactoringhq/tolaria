import { describe, expect, it } from "vitest";
import { MOCK_ENTRIES } from "../mock-tauri/mock-entries";
import type { VaultEntry } from "../types";
import { entriesForPinnedFavorite } from "./pinnedFavoriteScope";

function note(title: string, overrides: Partial<VaultEntry> = {}): VaultEntry {
	return {
		...MOCK_ENTRIES[0],
		path: `/vault/${title.toLowerCase()}.md`,
		filename: `${title.toLowerCase()}.md`,
		title,
		aliases: [],
		isA: "Note",
		relationships: {},
		belongsTo: [],
		relatedTo: [],
		outgoingLinks: [],
		favorite: false,
		archived: false,
		...overrides,
	};
}

describe("entriesForPinnedFavorite", () => {
	const alice = note("Alice");
	const roadmap = note("Roadmap");
	const backlinker = note("Backlinker", {
		relationships: { "Related to": ["[[Community]]"] },
		outgoingLinks: ["Community"],
	});
	const bodyOnly = note("Body Only");
	const topicType = note("Topic", { isA: "Type" });
	const community = note("Community", {
		isA: "Topic",
		favorite: true,
		relationships: {
			Type: ["[[Topic]]"],
			People: ["[[Alice]]", "[[alice|Alice again]]"],
			"Belongs to": ["[[Roadmap]]", "[[Missing note]]"],
		},
		outgoingLinks: ["Body Only"],
	});
	const entries = [alice, roadmap, backlinker, bodyOnly, topicType, community];

	it("keeps the favorite and the notes its relationships link to", () => {
		expect(
			entriesForPinnedFavorite(community, entries).map((entry) => entry.title),
		).toEqual(["Alice", "Roadmap", "Community"]);
	});

	it("leaves out the type, body links, backlinks and unresolved links", () => {
		const titles = entriesForPinnedFavorite(community, entries).map(
			(entry) => entry.title,
		);
		expect(titles).not.toContain("Topic");
		expect(titles).not.toContain("Body Only");
		expect(titles).not.toContain("Backlinker");
	});

	it("scopes to the favorite alone when it has no relationships", () => {
		expect(entriesForPinnedFavorite(alice, entries)).toEqual([alice]);
	});
});
