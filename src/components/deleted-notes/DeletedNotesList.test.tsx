import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RemoteError } from "../../../packages/collab-client/src/remoteHttp";
import type {
	DeletedNote,
	DeletedNotesResponse,
} from "../../../packages/protocol/src/index";
import { onPhone } from "../../hooks/phoneNoteStackStore.testUtils";
import {
	MockIntersectionObserver,
	observeByHand,
	reportLatest,
} from "../../hooks/useNearViewportOnce.testUtils";
import { deletedNote } from "../../lib/deletedNotes/deletedNotes.testUtils";
import {
	deletedNotesChanged,
	shownDeletedNote,
} from "../../lib/deletedNotes/deletedNotesStore";
import type { RemoteNoteHistory } from "../../lib/noteHistory/noteHistoryClient";
import { resetVaultAccessForTests } from "../../lib/sharing/vaultAccess";
import { trackEvent } from "../../lib/telemetry";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import { DeletedNotesList } from "./DeletedNotesList";
import {
	answerHistory,
	leaveOwnVault,
	openOwnVault,
} from "./deletedNotesView.testUtils";

vi.mock("../../lib/noteHistory/noteHistoryClient");
vi.mock("../../lib/telemetry", () => ({ trackEvent: vi.fn() }));

const NOW = new Date("2026-12-28T12:00:00.000Z");
const VENUES = deletedNote();
const BUDGET = deletedNote({
	path: "budget.md",
	title: "Budget draft",
	type: "Project",
	deletedAt: "2026-12-20T10:00:00.000Z",
	deletedBy: "Tim Blom",
	checkpoint: "b".repeat(40),
});
const RETRO = deletedNote({
	path: "autumn-retro.md",
	title: "Autumn retro",
	checkpoint: "c".repeat(40),
});
const A_YEAR_AGO = new Date("2025-12-28T12:00:00.000Z");
const PROJECT = makeEntry({
	path: "project.md",
	title: "Project",
	isA: "Type",
	color: "green",
});

function renderList(onLeave = () => {}) {
	return render(
		<TooltipProvider>
			<DeletedNotesList
				entries={[PROJECT]}
				sidebarCollapsed={false}
				onLeave={onLeave}
				locale="en"
			/>
		</TooltipProvider>,
	);
}

function row(name: RegExp): Promise<HTMLElement> {
	return screen.findByRole("option", { name });
}

/** One part of the list; `next` is where the one after it begins. */
function part(
	notes: DeletedNote[],
	next: string | null = null,
): DeletedNotesResponse {
	return { notes, next };
}

/** What the server answers, one after the other. */
function answerParts(...answers: (DeletedNotesResponse | Error)[]) {
	const deleted = vi.fn<RemoteNoteHistory["deleted"]>();
	for (const answer of answers) {
		if (answer instanceof Error) deleted.mockRejectedValueOnce(answer);
		else deleted.mockResolvedValueOnce(answer);
	}
	return answerHistory({ deleted });
}

function answerNotes(...notes: DeletedNote[]) {
	return answerHistory({ deleted: vi.fn().mockResolvedValue(part(notes)) });
}

async function searchBox(): Promise<HTMLElement> {
	fireEvent.click(screen.getByRole("button", { name: /search/i }));
	return screen.findByRole("textbox");
}

beforeEach(async () => {
	vi.clearAllMocks();
	vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
	await openOwnVault();
});

afterEach(async () => {
	vi.useRealTimers();
	await leaveOwnVault();
});

describe("the notes that were deleted", () => {
	it("shows who deleted them and when, back to where the plan ends", async () => {
		const { deleted } = answerNotes(VENUES, BUDGET);
		renderList();
		expect(await row(/venue-shortlist/)).toHaveTextContent(
			"Deleted by you on December 26",
		);
		expect(await row(/Budget draft/)).toHaveTextContent(
			"Deleted by Tim Blom on December 20",
		);
		expect(screen.getByText("Recently deleted")).toBeVisible();
		expect(deleted).toHaveBeenCalledExactlyOnceWith({ since: A_YEAR_AGO });
	});

	it("asks for all of them where the plan has no end", async () => {
		await openOwnVault(null);
		const { deleted } = answerNotes();
		renderList();
		expect(await screen.findByText("No deleted notes")).toBeVisible();
		expect(deleted).toHaveBeenCalledExactlyOnceWith({ since: null });
	});

	it("says how far back it looked when there is none", async () => {
		answerNotes();
		renderList();
		expect(
			await screen.findByText("Nothing deleted in the last 12 months"),
		).toBeVisible();
	});

	it("shows a type the way the vault does", async () => {
		answerNotes(VENUES, BUDGET);
		renderList();
		const icon = (name: RegExp) =>
			row(name).then((found) =>
				found.querySelector<SVGElement>("[data-testid=type-icon]"),
			);
		expect((await icon(/Budget draft/))?.style.color).toBe(
			"var(--accent-green)",
		);
		expect((await icon(/venue-shortlist/))?.style.color).not.toBe(
			"var(--accent-green)",
		);
	});

	it("finds one by its title or by who deleted it", async () => {
		answerNotes(VENUES, BUDGET);
		renderList();
		await row(/Budget draft/);
		const search = await searchBox();
		fireEvent.change(search, { target: { value: "tim" } });
		await vi.waitFor(() => {
			expect(screen.getAllByRole("option")).toHaveLength(1);
		});
		expect(await row(/Budget draft/)).toBeVisible();
		fireEvent.change(search, { target: { value: "nothing like it" } });
		expect(await screen.findByText("No matching notes")).toBeVisible();
	});

	it.each([
		["editor", 0],
		["viewer", 1],
	] as const)(
		"are only for people who may change the vault: %s",
		async (role, left) => {
			resetVaultAccessForTests({
				kind: "shared",
				access: { subject: "u_1", grants: [{ scope: "*", role }] },
			});
			answerNotes(VENUES);
			const onLeave = vi.fn();
			renderList(onLeave);
			await row(/venue-shortlist/);
			expect(onLeave).toHaveBeenCalledTimes(left);
		},
	);

	it("can be asked for again after a failure", async () => {
		answerParts(new Error("offline"), part([VENUES]));
		renderList();
		expect(
			await screen.findByText("The deleted notes couldn’t be loaded."),
		).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		expect(await row(/venue-shortlist/)).toBeVisible();
		expect(screen.queryByText(/couldn’t be loaded/)).toBeNull();
	});

	it("are read again after a note was deleted or came back", async () => {
		answerParts(part([VENUES]), part([VENUES, BUDGET]));
		renderList();
		await row(/venue-shortlist/);
		act(() => deletedNotesChanged());
		expect(await row(/Budget draft/)).toBeVisible();
		expect(trackEvent).toHaveBeenCalledExactlyOnceWith("deleted_notes_opened", {
			count: 1,
		});
	});
});

/** Scrolls to where so many parts end, once they are there. */
async function reachEndOf(parts: number): Promise<void> {
	await vi.waitFor(() =>
		expect(MockIntersectionObserver.instances).toHaveLength(parts),
	);
	reportLatest(true);
}

describe("a list that is longer than one part", () => {
	beforeEach(observeByHand);

	it("goes on when its end comes near, with the same limit", async () => {
		const { deleted } = answerParts(part([VENUES], "a.1"), part([BUDGET]));
		renderList();
		await row(/venue-shortlist/);
		reportLatest(false);
		expect(deleted).toHaveBeenCalledOnce();

		await reachEndOf(1);
		expect(await row(/Budget draft/)).toBeVisible();
		expect(screen.getAllByRole("option")).toHaveLength(2);
		expect(screen.queryByText("Loading…")).toBeNull();
		expect(deleted).toHaveBeenLastCalledWith({
			since: A_YEAR_AGO,
			cursor: "a.1",
		});
	});

	it("is searched to its end before nothing matches", async () => {
		answerParts(part([VENUES], "a.1"), part([], "b.1"), part([BUDGET]));
		renderList();
		await row(/venue-shortlist/);
		const search = await searchBox();
		fireEvent.change(search, { target: { value: "nothing like it" } });
		await vi.waitFor(() => expect(screen.queryByRole("option")).toBeNull());
		expect(screen.getByText("Loading…")).toBeVisible();
		await reachEndOf(1);
		await reachEndOf(2);
		expect(await screen.findByText("No matching notes")).toBeVisible();
		expect(screen.queryByText("Loading…")).toBeNull();
		fireEvent.change(search, { target: { value: "budget" } });
		expect(await row(/Budget draft/)).toBeVisible();
	});

	it("keeps what is there when the rest can't be loaded, and asks for it again", async () => {
		const { deleted } = answerParts(
			part([VENUES], "a.1"),
			new Error("offline"),
			part([BUDGET]),
		);
		renderList();
		await reachEndOf(1);
		expect(
			await screen.findByText("The deleted notes couldn’t be loaded."),
		).toBeVisible();
		expect(await row(/venue-shortlist/)).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		expect(await row(/Budget draft/)).toBeVisible();
		expect(await row(/venue-shortlist/)).toBeVisible();
		expect(deleted.mock.calls.map(([{ cursor }]) => cursor)).toEqual([
			undefined,
			"a.1",
			"a.1",
		]);
	});

	it("starts over when the server doesn't know any more where it went on", async () => {
		const { deleted } = answerParts(
			part([VENUES], "a.1"),
			new RemoteError(400, "cursor is not a place in this list"),
			part([BUDGET]),
		);
		renderList();
		await reachEndOf(1);
		expect(await row(/Budget draft/)).toBeVisible();
		expect(screen.getAllByRole("option")).toHaveLength(1);
		expect(deleted).toHaveBeenLastCalledWith({ since: expect.any(Date) });
	});

	it("leaves out a part that comes after the list was read again", async () => {
		let comeLate: (part: DeletedNotesResponse) => void = () => {};
		const deleted = vi
			.fn<RemoteNoteHistory["deleted"]>()
			.mockResolvedValueOnce(part([VENUES], "a.1"))
			.mockReturnValueOnce(
				new Promise((resolve) => {
					comeLate = resolve;
				}),
			)
			.mockResolvedValueOnce(part([RETRO]));
		answerHistory({ deleted });
		renderList();
		await reachEndOf(1);
		act(() => deletedNotesChanged());
		await row(/Autumn retro/);
		await act(async () => comeLate(part([BUDGET])));
		expect(screen.getAllByRole("option")).toHaveLength(1);
	});

	it("isn't empty because its first part is", async () => {
		answerParts(part([], "a.1"), part([VENUES, BUDGET], "b.1"), part([RETRO]));
		renderList();
		await reachEndOf(1);
		expect(screen.queryByText(/Nothing deleted/)).toBeNull();
		await reachEndOf(2);
		await row(/Autumn retro/);
		expect(trackEvent).toHaveBeenCalledExactlyOnceWith("deleted_notes_opened", {
			count: 2,
		});
	});
});

describe("the chosen one", () => {
	it("is marked, and stands beside the list until the list goes", async () => {
		answerNotes(VENUES, BUDGET);
		const { unmount } = renderList();
		const budget = await row(/Budget draft/);
		expect(budget).toHaveAttribute("aria-selected", "false");
		fireEvent.click(budget);
		expect(shownDeletedNote()).toEqual(BUDGET);
		expect(budget).toHaveAttribute("aria-selected", "true");
		unmount();
		expect(shownDeletedNote()).toBeNull();
	});

	it("takes the screen on a phone", async () => {
		answerNotes(VENUES);
		const { showPreview } = onPhone("list");
		renderList();
		expect(screen.getByTestId("phone-open-navigation")).toBeVisible();
		fireEvent.click(await row(/venue-shortlist/));
		expect(showPreview).toHaveBeenCalledOnce();
	});
});
