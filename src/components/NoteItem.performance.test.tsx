import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { makeEntry } from "../test-utils/noteListTestUtils";
import { workspaceIdentityFromVault } from "../utils/workspaces";
import { NoteItem } from "./NoteItem";

describe("NoteItem workspace badges", () => {
	it("skips workspace lookups for rows without a workspace", () => {
		const readWorkspace = vi.fn(() => undefined);
		const entry = makeEntry();
		const other = {
			...makeEntry({ path: "/other.md" }),
			get workspace() {
				return readWorkspace();
			},
		};

		render(
			<NoteItem
				entry={entry}
				allEntries={[entry, other]}
				isSelected={false}
				typeEntryMap={{}}
				onClickNote={vi.fn()}
			/>,
		);

		expect(screen.queryByTestId("workspace-badge")).toBeNull();
		expect(readWorkspace).not.toHaveBeenCalled();
	});

	it("checks workspace aliases once per list and stops at the second distinct alias", () => {
		const workspace = workspaceIdentityFromVault({
			path: "/personal",
			label: "Personal",
		});
		const first = makeEntry({ workspace });
		const second = makeEntry({ path: "/second.md", workspace });
		const readWorkspace = vi.fn(() => workspace);
		const other = {
			...makeEntry({ path: "/other.md" }),
			get workspace() {
				return readWorkspace();
			},
		};
		const entries = [
			first,
			second,
			makeEntry({ workspace: { ...workspace, alias: "" } }),
			other,
		];
		const props = { isSelected: false, typeEntryMap: {}, onClickNote: vi.fn() };
		const view = render(
			<>
				<NoteItem {...props} entry={first} allEntries={entries} />
				<NoteItem {...props} entry={second} allEntries={entries} />
			</>,
		);

		expect(screen.queryByTestId("workspace-badge")).toBeNull();
		expect(readWorkspace).toHaveBeenCalledTimes(1);

		const anotherWorkspace = makeEntry({
			path: "/new.md",
			workspace: { ...workspace, alias: "another" },
		});
		view.rerender(
			<NoteItem
				{...props}
				entry={first}
				allEntries={[first, anotherWorkspace, other]}
			/>,
		);
		expect(screen.getByTestId("workspace-badge")).toHaveTextContent("PE");
		expect(readWorkspace).toHaveBeenCalledTimes(1);
	});
});
