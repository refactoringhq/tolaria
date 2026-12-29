import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberOwnDeletion } from "../../hooks/ownDeletions";
import { publishPhoneNoteStack } from "../../hooks/phoneNoteStackStore";
import { onPhone } from "../../hooks/phoneNoteStackStore.testUtils";
import {
	allSelection,
	makeIndexedEntry,
} from "../../test-utils/noteListTestUtils";
import type { VaultEntry } from "../../types";
import { useNoteListDeletionFocus } from "./useNoteListDeletionFocus";

const notes = [0, 1, 2, 3].map((index) => makeIndexedEntry(index));

/** The person at this window deletes them, as opposed to somebody or something else. */
function deleteHere(...deleted: VaultEntry[]) {
	rememberOwnDeletion(deleted.map((entry) => entry.path));
}

function setup(visible = notes) {
	const openNote = vi.fn();
	const focusList = vi.fn();
	const initialProps = {
		entries: notes,
		visible,
		selection: allSelection,
		loading: false,
	};
	const hook = renderHook(
		(props) => useNoteListDeletionFocus({ ...props, openNote, focusList }),
		{ initialProps },
	);
	/** The notes that are left in the vault and, of those, the ones the list shows. */
	const leave = (entries: VaultEntry[], left = entries) =>
		hook.rerender({ ...initialProps, entries, visible: left });
	return { ...hook, initialProps, leave, openNote, focusList };
}

afterEach(() => publishPhoneNoteStack(null));

describe("note list focus after deletion", () => {
	it("reuses the vault path index when callback identities change", () => {
		const entries = [...notes];
		const map = vi.spyOn(entries, "map");
		const openNote = vi.fn();
		const initialFocusList = vi.fn();
		const initialProps = {
			entries,
			visible: entries,
			selection: allSelection,
			loading: false,
			focusList: initialFocusList,
		};
		const hook = renderHook(
			(props) => useNoteListDeletionFocus({ ...props, openNote }),
			{ initialProps },
		);

		hook.rerender({
			...initialProps,
			focusList: vi.fn(),
		});

		expect(map).toHaveBeenCalledOnce();
	});

	it("opens the next note using the filtered, sorted visible order", () => {
		const hook = setup([notes[3], notes[1], notes[0]]);
		deleteHere(notes[1]);
		hook.leave([notes[0], notes[2], notes[3]], [notes[3], notes[0]]);
		expect(hook.openNote).toHaveBeenCalledExactlyOnceWith(notes[0]);
	});

	it("opens the previous note when the last visible note is deleted", () => {
		const hook = setup([notes[2], notes[0]]);
		deleteHere(notes[0]);
		hook.leave(notes.slice(1), [notes[2]]);
		expect(hook.openNote).toHaveBeenCalledExactlyOnceWith(notes[2]);
	});

	it("keeps an empty list empty", () => {
		const hook = setup([notes[0]]);
		deleteHere(notes[0]);
		hook.leave(notes.slice(1), []);
		expect(hook.openNote).not.toHaveBeenCalled();
	});

	it("skips every deleted note in a batch", () => {
		const hook = setup();
		deleteHere(notes[1], notes[2]);
		hook.leave([notes[0], notes[3]]);
		expect(hook.openNote).toHaveBeenCalledExactlyOnceWith(notes[3]);
	});

	it("does not change selection for filtering, sorting, or a sidebar switch", () => {
		const hook = setup();
		hook.rerender({ ...hook.initialProps, visible: [notes[3], notes[0]] });
		hook.rerender({
			...hook.initialProps,
			entries: [],
			visible: [],
			selection: { kind: "filter", filter: "inbox" },
		});
		expect(hook.openNote).not.toHaveBeenCalled();
	});

	it("leaves selection to the rename flow when a path is replaced", () => {
		const hook = setup();
		const renamed = makeIndexedEntry(4, { title: notes[0].title });
		hook.leave([renamed, ...notes.slice(1)]);
		expect(hook.openNote).not.toHaveBeenCalled();
	});

	it("opens nothing for a note that somebody or something else removed (TOL-671)", () => {
		const hook = setup();
		hook.leave(notes.slice(1));
		expect(hook.openNote).not.toHaveBeenCalled();
		expect(hook.focusList).not.toHaveBeenCalled();
	});

	it("goes on from the deleted note, not from another one that is gone by then", () => {
		const hook = setup();
		deleteHere(notes[2]);
		hook.leave([notes[1], notes[3]]);
		expect(hook.openNote).toHaveBeenCalledExactlyOnceWith(notes[3]);
	});

	it("waits until the deleted note has left the list", () => {
		const hook = setup();
		deleteHere(notes[0]);
		hook.leave([...notes]);
		expect(hook.openNote).not.toHaveBeenCalled();
		hook.leave(notes.slice(1));
		expect(hook.openNote).toHaveBeenCalledExactlyOnceWith(notes[1]);
	});

	it("answers a deletion once: the note came back, and something else removed it", () => {
		const hook = setup();
		deleteHere(notes[0]);
		hook.leave(notes.slice(1));
		hook.leave([...notes]);
		hook.openNote.mockClear();
		hook.leave(notes.slice(1));
		expect(hook.openNote).not.toHaveBeenCalled();
	});

	it("forgets a deletion the list didn't show", () => {
		const hook = setup([notes[1], notes[2]]);
		deleteHere(notes[0]);
		hook.leave(notes.slice(1), [notes[1], notes[2]]);
		hook.leave([...notes]);
		hook.leave(notes.slice(1));
		expect(hook.openNote).not.toHaveBeenCalled();
	});

	it("opens the next note on a phone that shows the deleted one", () => {
		onPhone("note");
		const hook = setup();
		deleteHere(notes[0]);
		hook.leave(notes.slice(1));
		expect(hook.openNote).toHaveBeenCalledExactlyOnceWith(notes[1]);
	});

	it.each(["list", "navigation"] as const)(
		"leaves a phone where it is: %s",
		(pane) => {
			onPhone(pane);
			const hook = setup();
			deleteHere(notes[0]);
			hook.leave(notes.slice(1));
			expect(hook.openNote).not.toHaveBeenCalled();
		},
	);

	it("restores keyboard focus after opening the replacement", async () => {
		const hook = setup();
		deleteHere(notes[0]);
		hook.leave(notes.slice(1));
		await act(
			() =>
				new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
		);
		expect(hook.focusList).toHaveBeenCalledOnce();
		expect(hook.openNote.mock.invocationCallOrder[0]).toBeLessThan(
			hook.focusList.mock.invocationCallOrder[0],
		);
	});
});
