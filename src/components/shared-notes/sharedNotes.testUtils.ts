import { act } from "@testing-library/react";
import { vi } from "vitest";
import {
	ACCESS_LINK_SUBJECT_PREFIX,
	type AccessRole,
} from "../../../packages/protocol/src/index";
import {
	type PhoneNoteStackControls,
	publishPhoneNoteStack,
} from "../../hooks/phoneNoteStackStore";
import {
	leaveHostedFront,
	NO_ACCOUNT,
	openHostedFront,
	stubFront,
} from "../../lib/account/account.testUtils";
import { resetAccountForTests } from "../../lib/account/accountStore";
import type { Account } from "../../lib/account/accountTypes";
import { resetVaultDescriptionForTests } from "../../lib/account/vaultDescription";
import { resetSharedListForTests } from "../../lib/sharing/sharedList";
import { resetSharedNotesLoadForTests } from "../../lib/sharing/sharedNotesLoad";
import { resetSharedNotesReaderForTests } from "../../lib/sharing/sharedNotesReader";
import type { IncomingShare } from "../../lib/sharing/sharesApi";
import { resetSharingForTests } from "../../lib/sharing/sharingStore";
import {
	getVaultAccess,
	resetVaultAccessForTests,
} from "../../lib/sharing/vaultAccess";
import { applySharedVaultBase } from "../../lib/vaultBackend/remoteConfig";

export const BREAD = "recipes/bread.md";
const FRONT = "https://front.test";
const VAULT = "/vaults/v_1";
const LINK = "/links/mFj2-XqK3_9sWbT1uYpQ0A.R8h_3-kd";

const OWNER = {
	userId: "u_nora",
	name: "Nora Lindqvist",
	email: "nora@example.com",
	github: null,
};

/** Someone Nora shares notes with, who has no vault yet. */
export const IRIS: Account = {
	...NO_ACCOUNT,
	user: {
		id: "u_iris",
		name: "Iris Blom",
		email: "iris@example.com",
		github: null,
	},
};

/** What Nora shared with the person of a test: one note to read, unless it says otherwise. */
export function shared(overrides: Partial<IncomingShare> = {}): IncomingShare {
	return {
		id: `s_${overrides.scope ?? "bread"}`,
		vaultId: "v_1",
		scope: BREAD,
		role: "viewer",
		owner: OWNER,
		title: "Bread",
		vault: { name: "Kitchen" },
		...overrides,
	};
}

function open(path: string, subject: string, role: AccessRole): void {
	openHostedFront(path);
	applySharedVaultBase();
	resetVaultAccessForTests({
		kind: "shared",
		access: { subject, grants: [{ scope: BREAD, role }] },
	});
}

/** Someone with an account whom Nora gave this note, on its page. */
export function openAsGuest(role: AccessRole = "viewer"): void {
	open(`${VAULT}/?note=recipes%2Fbread.md`, "u_iris", role);
	resetAccountForTests({ status: "ready", account: IRIS });
}

/** Someone without an account who opened the note's public link. */
export function openAsVisitor(role: AccessRole = "viewer"): void {
	open(`${LINK}/`, `${ACCESS_LINK_SUBJECT_PREFIX}l_1`, role);
}

/** The server still grants what this page started with. */
function answerAccess(): Response {
	const state = getVaultAccess();
	return state.kind === "shared"
		? Response.json({ access: state.access })
		: new Response("", { status: 404 });
}

/** What the front answers when asked who shared the note, and what else is shared. */
export function answerSharedNotes(incoming: IncomingShare[] = []) {
	return stubFront({
		[`${FRONT}${VAULT}/v1/vault`]: answerAccess,
		[`${FRONT}${LINK}/v1/vault`]: answerAccess,
		"/api/vaults/v_1": () =>
			Response.json({ vault: { name: "Kitchen" }, owner: OWNER }),
		[`${LINK}/about`]: () =>
			Response.json({
				path: BREAD,
				title: "Bread",
				role: "viewer",
				owner: { name: OWNER.name },
				readOnly: false,
			}),
		"/api/shares/incoming": () => Response.json({ shares: incoming }),
		"/api/shares": () => Response.json({ vaultId: null, shares: [] }),
	});
}

/** The phone layout, showing `pane`. */
export function onPhone(
	pane: PhoneNoteStackControls["pane"],
): PhoneNoteStackControls {
	const controls = {
		active: true,
		pane,
		backToList: vi.fn(),
		showNavigation: vi.fn(),
		showList: vi.fn(),
		showNote: vi.fn(),
	};
	act(() => publishPhoneNoteStack(controls));
	return controls;
}

export async function leaveSharedNotes(): Promise<void> {
	// What the page still asks is answered first, so that no answer reaches the next test.
	await act(() => new Promise((resolve) => setTimeout(resolve)));
	act(() => publishPhoneNoteStack(null));
	leaveHostedFront();
	sessionStorage.clear();
	resetAccountForTests();
	resetSharedListForTests();
	resetSharingForTests();
	resetVaultAccessForTests();
	resetVaultDescriptionForTests();
	resetSharedNotesLoadForTests();
	resetSharedNotesReaderForTests();
}
