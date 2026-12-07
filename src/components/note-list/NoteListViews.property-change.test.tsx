import { act, render, screen } from "@testing-library/react";
import { Profiler, useEffect } from "react";
import { VirtuosoMockContext } from "react-virtuoso";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackEvent } from "../../lib/telemetry";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import type { VaultEntry } from "../../types";
import { ListView } from "./NoteListViews";

vi.mock("../../lib/telemetry", () => ({ trackEvent: vi.fn() }));

vi.unmock("react-virtuoso");

// Well under React's limit of 50 nested updates: one property write may only
// cost the list a handful of commits (TOL-530).
const MAX_COMMITS_PER_PROPERTY_WRITE = 4;

const alpha = makeEntry({ path: "/vault/alpha.md", title: "Alpha" });
const beta = makeEntry({ path: "/vault/beta.md", title: "Beta" });
const gamma = makeEntry({ path: "/vault/gamma.md", title: "Gamma" });
const prioritizedBeta = { ...beta, properties: { priority: "high" } };

const mounts = new Map<string, number>();

function CountedRow({ entry }: { entry: VaultEntry }) {
	useEffect(() => {
		mounts.set(entry.path, (mounts.get(entry.path) ?? 0) + 1);
	}, [entry.path]);
	return <span>{entry.title}</span>;
}

const renderItem = (entry: VaultEntry) => <CountedRow entry={entry} />;

function SortedByPriority({
	entries,
	onCommit,
}: {
	entries: VaultEntry[];
	onCommit: () => void;
}) {
	return (
		<VirtuosoMockContext.Provider
			value={{ viewportHeight: 600, itemHeight: 40 }}
		>
			<Profiler id="note-list" onRender={onCommit}>
				<ListView searched={entries} query="" renderItem={renderItem} />
			</Profiler>
		</VirtuosoMockContext.Provider>
	);
}

function recoveredNoteListEvents() {
	return vi
		.mocked(trackEvent)
		.mock.calls.filter(([event]) => event === "note_list_render_recovered");
}

describe("note list when a note property changes (TOL-530)", () => {
	beforeEach(() => {
		mounts.clear();
		vi.mocked(trackEvent).mockClear();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("changes and deletes a property that reorders the list without remounting rows or looping", () => {
		let commits = 0;
		const onCommit = () => {
			commits += 1;
		};
		const view = render(
			<SortedByPriority entries={[alpha, beta, gamma]} onCommit={onCommit} />,
		);

		commits = 0;
		act(() =>
			view.rerender(
				<SortedByPriority
					entries={[prioritizedBeta, alpha, gamma]}
					onCommit={onCommit}
				/>,
			),
		);
		expect(commits).toBeLessThanOrEqual(MAX_COMMITS_PER_PROPERTY_WRITE);

		commits = 0;
		act(() =>
			view.rerender(
				<SortedByPriority entries={[alpha, beta, gamma]} onCommit={onCommit} />,
			),
		);
		expect(commits).toBeLessThanOrEqual(MAX_COMMITS_PER_PROPERTY_WRITE);

		expect([...mounts.values()]).toEqual([1, 1, 1]);
		expect(recoveredNoteListEvents()).toEqual([]);
		expect(screen.getByText("Beta")).toBeInTheDocument();
	});
});
