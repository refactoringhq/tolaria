import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { makeEntry } from "../test-utils/noteListTestUtils";
import type { VaultEntry } from "../types";
import { useEntryMutations } from "./useVaultLoaderEntryActions";

const AGENDA = makeEntry({ path: "agenda.md", title: "Agenda" });
const VENUES = makeEntry({ path: "workshops/venues.md", title: "Venues" });

function openVault(entries: VaultEntry[]) {
	const trackNew = vi.fn();
	const { result } = renderHook(() => {
		const [listed, setEntries] = useState(entries);
		return { listed, ...useEntryMutations(setEntries, trackNew) };
	});
	return { result, trackNew };
}

it("puts notes back that were deleted, without marking them as new", () => {
	const { result, trackNew } = openVault([AGENDA, VENUES]);
	act(() => result.current.removeEntries([VENUES.path]));
	act(() => result.current.putBackEntries([VENUES]));
	expect(result.current.listed.map(({ path }) => path).sort()).toEqual([
		"agenda.md",
		"workshops/venues.md",
	]);
	expect(trackNew).not.toHaveBeenCalled();
});

it("puts nothing back that is there already", () => {
	const { result } = openVault([AGENDA]);
	const before = result.current.listed;
	act(() => result.current.putBackEntries([{ ...AGENDA, title: "Old" }]));
	expect(result.current.listed).toBe(before);
});
