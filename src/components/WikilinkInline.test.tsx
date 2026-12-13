import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	rememberNoteHeadings,
	resetNoteHeadingIndexForTests,
} from "../hooks/noteHeadingIndex";
import { makeEntry } from "../test-utils/noteListTestUtils";
import { WikilinkInline } from "./WikilinkInline";
import {
	_wikilinkEntriesRef,
	_wikilinkSourcePathRef,
} from "./wikilinkRenderContext";

vi.mock("../lib/vaultBackend", () => ({
	createVaultBackend: () => ({
		files: {
			read: vi.fn(async () => ({ content: "# Plan\n\n## Setup\n" })),
		},
	}),
}));

const plan = makeEntry({
	path: "/vault/plan.md",
	filename: "plan.md",
	title: "Project Plan",
	icon: "rocket",
});

function renderLink(target: string) {
	render(<WikilinkInline target={target} />);
	return document.querySelector<HTMLElement>(".wikilink");
}

beforeEach(() => {
	_wikilinkEntriesRef.current = [plan];
	_wikilinkSourcePathRef.current = null;
});

afterEach(() => {
	resetNoteHeadingIndexForTests();
	_wikilinkEntriesRef.current = [];
});

describe("WikilinkInline", () => {
	it("shows the note title for a plain link", () => {
		const link = renderLink("plan");

		expect(link?.textContent).toBe("Project Plan");
		expect(link?.className).toBe("wikilink");
	});

	it("shows the note title and heading for a heading link", () => {
		rememberNoteHeadings("/vault/plan.md", "# Plan\n\n## Setup\n");

		const link = renderLink("plan#Setup");

		expect(link?.textContent).toBe("Project Plan › Setup");
		expect(link?.className).toBe("wikilink");
		expect(link?.dataset.target).toBe("plan#Setup");
	});

	it("keeps the label of a labelled heading link", () => {
		expect(renderLink("plan#Setup|the setup")?.textContent).toBe("the setup");
	});

	it("shows only the heading for a same-note heading link", () => {
		_wikilinkSourcePathRef.current = "/vault/plan.md";
		rememberNoteHeadings("/vault/plan.md", "## Setup\n");

		const link = renderLink("#Setup");

		expect(link?.textContent).toBe("Setup");
		expect(link?.className).toBe("wikilink");
	});

	it("marks a link to a missing heading as partly broken", () => {
		rememberNoteHeadings("/vault/plan.md", "## Setup\n");

		expect(renderLink("plan#Deploy")?.className).toBe(
			"wikilink wikilink--partly-broken",
		);
	});

	it("loads the headings of a note it has not seen yet", async () => {
		const link = renderLink("plan#Missing");
		expect(link?.className).toBe("wikilink");

		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(screen.getByText("Project Plan › Missing").className).toBe(
			"wikilink wikilink--partly-broken",
		);
	});

	it("renders a link to a note whose title contains # as that note", () => {
		_wikilinkEntriesRef.current = [
			plan,
			makeEntry({
				path: "/vault/c-notes.md",
				filename: "c-notes.md",
				title: "C# Notes",
			}),
		];

		const link = renderLink("C# Notes");

		expect(link?.textContent).toBe("C# Notes");
		expect(link?.className).toBe("wikilink");
	});

	it("keeps a link to a missing note fully broken", () => {
		const link = renderLink("missing-note#Setup");

		expect(link?.className).toBe("wikilink wikilink--broken");
		expect(link?.textContent).toBe("Missing Note › Setup");
	});
});
