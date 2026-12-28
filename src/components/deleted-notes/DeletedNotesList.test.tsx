import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { DeletedNote } from "../../../packages/protocol/src/index";
import { onPhone } from "../../hooks/phoneNoteStackStore.testUtils";
import { deletedNote } from "../../lib/deletedNotes/deletedNotes.testUtils";
import {
	deletedNotesChanged,
	shownDeletedNote,
} from "../../lib/deletedNotes/deletedNotesStore";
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

function answerNotes(...notes: DeletedNote[]) {
	return answerHistory({ deleted: vi.fn().mockResolvedValue(notes) });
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
		expect(deleted).toHaveBeenCalledWith(new Date("2025-12-28T12:00:00.000Z"));
	});

	it("asks for all of them where the plan has no end", async () => {
		await openOwnVault(null);
		const { deleted } = answerNotes();
		renderList();
		expect(await screen.findByText("No deleted notes")).toBeVisible();
		expect(deleted).toHaveBeenCalledWith(null);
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
		fireEvent.click(screen.getByRole("button", { name: /search/i }));
		const search = await screen.findByRole("textbox");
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
		const deleted = vi
			.fn()
			.mockRejectedValueOnce(new Error("offline"))
			.mockResolvedValue([VENUES]);
		answerHistory({ deleted });
		renderList();
		expect(
			await screen.findByText("The deleted notes couldn’t be loaded."),
		).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		expect(await row(/venue-shortlist/)).toBeVisible();
		expect(screen.queryByText(/couldn’t be loaded/)).toBeNull();
	});

	it("are read again after a note was deleted or came back", async () => {
		const deleted = vi
			.fn()
			.mockResolvedValueOnce([VENUES])
			.mockResolvedValue([VENUES, BUDGET]);
		answerHistory({ deleted });
		renderList();
		await row(/venue-shortlist/);
		act(() => deletedNotesChanged());
		expect(await row(/Budget draft/)).toBeVisible();
		expect(trackEvent).toHaveBeenCalledExactlyOnceWith("deleted_notes_opened", {
			count: 1,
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
