import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import {
	getSharing,
	resetSharingForTests,
	type SharingState,
} from "../../lib/sharing/sharingStore";
import { TooltipProvider } from "../ui/tooltip";
import { ShareNoteButton } from "./ShareNoteButton";

/** The Share dialog of a note, opened from its button, with the share API behind it. */

export const NOTE = "notes/plan.md";
export const TITLE = "The plan";

export function available(state: Partial<SharingState> = {}): SharingState {
	return {
		status: "available",
		vaultId: "v_1",
		outgoing: [],
		invitations: [],
		incoming: [],
		seats: null,
		links: [],
		...state,
	};
}

type Answers = Record<string, (init: RequestInit) => Response>;

/** The share API: `answers` by method and address; its lists say what the page knows already. */
export function shareApi(answers: Answers = {}) {
	const known = new Map(Object.entries(answers));
	const fetch = vi.fn(
		async (input: RequestInfo | URL, init: RequestInit = {}) => {
			const answer = known.get(`${init.method ?? "GET"} ${String(input)}`);
			if (answer) return answer(init);
			if (String(input) === "/api/shares/incoming")
				return Response.json({ shares: [] });
			const { outgoing, ...rest } = getSharing();
			return Response.json({ ...rest, shares: outgoing });
		},
	);
	vi.stubGlobal("fetch", fetch);
	return fetch;
}

/** What was sent with this method, oldest first. */
export function bodiesSent(
	fetch: ReturnType<typeof shareApi>,
	method: string,
): unknown[] {
	return fetch.mock.calls
		.filter(([, init]) => init?.method === method)
		.map(([, init]) => (init?.body ? JSON.parse(String(init.body)) : null));
}

export async function openShareDialog(state: SharingState): Promise<void> {
	resetSharingForTests(state);
	render(
		<TooltipProvider>
			<ShareNoteButton notePath={NOTE} noteTitle={TITLE} />
		</TooltipProvider>,
	);
	fireEvent.click(screen.getByTestId("share-note-button"));
	await screen.findByTestId("share-dialog");
}

export function chooseOption(trigger: HTMLElement, name: string): void {
	fireEvent.pointerDown(trigger, {
		button: 0,
		ctrlKey: false,
		pointerType: "mouse",
	});
	fireEvent.click(screen.getByRole("option", { name }));
}

export function inviteFromDialog(who: string): void {
	fireEvent.change(screen.getByTestId("share-invitee"), {
		target: { value: who },
	});
	fireEvent.click(screen.getByTestId("share-invite"));
}
