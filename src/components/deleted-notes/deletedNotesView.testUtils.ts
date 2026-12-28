import { act } from "@testing-library/react";
import { vi } from "vitest";
import { publishPhoneNoteStack } from "../../hooks/phoneNoteStackStore";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	stubFront,
} from "../../lib/account/account.testUtils";
import { resetAccountForTests } from "../../lib/account/accountStore";
import type { Account } from "../../lib/account/accountTypes";
import { closeDeletedNote } from "../../lib/deletedNotes/deletedNotesStore";
import {
	askDeletedNotesSupport,
	resetDeletedNotesSupportForTests,
} from "../../lib/deletedNotes/deletedNotesSupport";
import {
	noteHistoryClient,
	type RemoteNoteHistory,
} from "../../lib/noteHistory/noteHistoryClient";
import { resetVaultAccessForTests } from "../../lib/sharing/vaultAccess";

/**
 * What the server answers about the past of notes. The test file mocks `noteHistoryClient`
 * itself (`vi.mock`), and like the real one it is a new client for every caller.
 */
export function answerHistory(answers: Partial<RemoteNoteHistory>) {
	const client = {
		deleted: vi
			.fn<RemoteNoteHistory["deleted"]>()
			.mockResolvedValue({ notes: [], next: null }),
		list: vi.fn<RemoteNoteHistory["list"]>().mockResolvedValue([]),
		read: vi.fn<RemoteNoteHistory["read"]>().mockResolvedValue(""),
		restore: vi
			.fn<RemoteNoteHistory["restore"]>()
			.mockResolvedValue("restored"),
		...answers,
	};
	vi.mocked(noteHistoryClient).mockImplementation(() => ({ ...client }));
	return client;
}

/** Nora in her own vault, whose plan keeps deleted notes for `historyMonths`. */
export async function openOwnVault(
	historyMonths: number | null = 12,
): Promise<void> {
	const account: Account = {
		...NORA,
		vault: NORA.vault && { ...NORA.vault, historyMonths },
	};
	openHostedFront();
	stubFront({
		"/api/account": () => Response.json(account),
		"https://front.test/v1/vault": () =>
			Response.json({ capabilities: ["history.deleted"] }),
	});
	resetVaultAccessForTests({ kind: "owner" });
	resetAccountForTests({ status: "ready", account });
	await askDeletedNotesSupport();
}

export async function leaveOwnVault(): Promise<void> {
	// What the page still asks is answered first, so that no answer reaches the next test.
	await act(() => new Promise((resolve) => setTimeout(resolve)));
	act(() => {
		closeDeletedNote();
		publishPhoneNoteStack(null);
	});
	leaveHostedFront();
	resetVaultAccessForTests();
	resetAccountForTests();
	resetDeletedNotesSupportForTests();
}
