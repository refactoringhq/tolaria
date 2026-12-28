import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	openHostedFront,
	stubFront,
} from "../lib/account/account.testUtils";
import {
	askDeletedNotesSupport,
	resetDeletedNotesSupportForTests,
} from "../lib/deletedNotes/deletedNotesSupport";
import {
	resetVaultAccessForTests,
	type VaultAccessState,
} from "../lib/sharing/vaultAccess";
import { publishPhoneNoteStack } from "./phoneNoteStackStore";
import { onPhone } from "./phoneNoteStackStore.testUtils";
import { useDeletedNotesOpener } from "./useDeletedNotesOpener";

const OWNER: VaultAccessState = { kind: "owner" };
const GUEST: VaultAccessState = {
	kind: "shared",
	access: { subject: "u_1", grants: [{ scope: "a.md", role: "editor" }] },
};

/** The window with a server that keeps deleted notes. */
async function openerIn(access: VaultAccessState, noteListVisible = true) {
	stubFront({
		"https://front.test/v1/vault": () =>
			Response.json({ capabilities: ["history.deleted"] }),
	});
	await askDeletedNotesSupport();
	resetVaultAccessForTests(access);
	const window = {
		noteListVisible,
		handleSetViewMode: vi.fn(),
		handleSetSelection: vi.fn(),
		uncoverNoteList: vi.fn(),
	};
	const { result } = renderHook(() => useDeletedNotesOpener(window));
	return { open: result.current, window };
}

beforeEach(() => {
	resetDeletedNotesSupportForTests();
	openHostedFront();
});

afterEach(() => {
	act(() => publishPhoneNoteStack(null));
	leaveHostedFront();
	resetVaultAccessForTests();
	resetDeletedNotesSupportForTests();
});

describe('opening "Recently deleted"', () => {
	it("shows it in the note list's place", async () => {
		const { open, window } = await openerIn(OWNER);

		open?.();

		expect(window.handleSetSelection).toHaveBeenCalledWith({
			kind: "filter",
			filter: "deleted",
		});
		expect(window.uncoverNoteList).toHaveBeenCalledOnce();
		expect(window.handleSetViewMode).not.toHaveBeenCalled();
	});

	it("brings the note list's place back when only the note is shown", async () => {
		const { open, window } = await openerIn(OWNER, false);

		open?.();

		expect(window.handleSetViewMode).toHaveBeenCalledWith("editor-list");
	});

	it("leaves the phone's navigation or note for the list", async () => {
		const { showList } = onPhone("navigation");
		const { open } = await openerIn(OWNER);

		open?.();

		expect(showList).toHaveBeenCalledOnce();
	});

	it("isn't possible for somebody who has single notes only", async () => {
		expect((await openerIn(GUEST)).open).toBeUndefined();
	});
});
