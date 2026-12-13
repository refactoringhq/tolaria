import { afterEach, describe, expect, it, vi } from "vitest";
import {
	rememberNoteHeadings,
	resetNoteHeadingIndexForTests,
} from "../hooks/noteHeadingIndex";
import { makeEntry } from "../test-utils/noteListTestUtils";
import {
	type HeadingSuggestionContext,
	headingSuggestionItems,
	parseHeadingQuery,
} from "./wikilinkHeadingSuggestions";

const plan = makeEntry({
	path: "/vault/docs/plan.md",
	filename: "plan.md",
	title: "Project Plan",
});
const index = makeEntry({
	path: "/vault/index.md",
	filename: "index.md",
	title: "Index",
});

function context(): HeadingSuggestionContext {
	return {
		entries: [plan, index],
		insertHeadingLink: vi.fn(),
		sourceEntry: index,
		vaultPath: "/vault",
	};
}

afterEach(() => resetNoteHeadingIndexForTests());

describe("parseHeadingQuery", () => {
	it("splits the note part from the heading filter", () => {
		expect(parseHeadingQuery("[[Project Plan#Set")).toEqual({
			noteQuery: "Project Plan",
			headingQuery: "Set",
		});
	});

	it("ignores a query without #", () => {
		expect(parseHeadingQuery("Project Plan")).toBeNull();
	});
});

describe("headingSuggestionItems", () => {
	it("lists the headings of the target note, once each", async () => {
		rememberNoteHeadings(
			"/vault/docs/plan.md",
			"# Plan\n## Setup\n## Next steps\n### Setup\n",
		);

		const items = await headingSuggestionItems(context(), "Project Plan#");

		expect(items?.map((item) => item.title)).toEqual([
			"Plan",
			"Setup",
			"Next steps",
		]);
		expect(items?.[0]?.noteType).toBe("Project Plan");
	});

	it("filters headings by what was typed after #", async () => {
		rememberNoteHeadings("/vault/docs/plan.md", "## Setup\n## Next steps\n");

		const items = await headingSuggestionItems(context(), "Project Plan#next");

		expect(items?.map((item) => item.title)).toEqual(["Next steps"]);
	});

	it("inserts the canonical note target with the heading", async () => {
		rememberNoteHeadings("/vault/docs/plan.md", "## Next steps\n");
		const ctx = context();

		const items = await headingSuggestionItems(ctx, "project plan#next");
		items?.[0]?.onItemClick();

		expect(ctx.insertHeadingLink).toHaveBeenCalledWith("docs/plan#Next steps");
	});

	it("lists the headings of the current note after a bare #", async () => {
		rememberNoteHeadings("/vault/index.md", "## Overview\n");
		const ctx = context();

		const items = await headingSuggestionItems(ctx, "#");
		items?.[0]?.onItemClick();

		expect(items?.map((item) => item.title)).toEqual(["Overview"]);
		expect(ctx.insertHeadingLink).toHaveBeenCalledWith("#Overview");
	});

	it("returns no items for an unknown note and null without #", async () => {
		expect(await headingSuggestionItems(context(), "Nope#x")).toEqual([]);
		expect(await headingSuggestionItems(context(), "Project")).toBeNull();
	});
});
