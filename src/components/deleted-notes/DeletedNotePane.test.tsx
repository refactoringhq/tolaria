import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RemoteError } from "../../../packages/collab-client/src/remoteHttp";
import type { DeletedNote } from "../../../packages/protocol/src/index";
import { onPhone } from "../../hooks/phoneNoteStackStore.testUtils";
import { deletedNote } from "../../lib/deletedNotes/deletedNotes.testUtils";
import {
	showDeletedNote,
	shownDeletedNote,
} from "../../lib/deletedNotes/deletedNotesStore";
import { resolveRemoteAttachmentUrl } from "../../lib/remoteAttachments";
import { trackEvent } from "../../lib/telemetry";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import { workspaceIdentityFromVault } from "../../utils/workspaces";
import { DeletedNotePane } from "./DeletedNotePane";
import {
	answerHistory,
	leaveOwnVault,
	openOwnVault,
} from "./deletedNotesView.testUtils";
import type { RestoreActions } from "./useDeletedNoteRestore";

vi.mock("../../lib/noteHistory/noteHistoryClient");
vi.mock("../../lib/telemetry", () => ({ trackEvent: vi.fn() }));
vi.mock("../../lib/remoteAttachments", () => ({
	resolveRemoteAttachmentUrl: vi.fn(),
}));

const NOW = new Date("2026-12-28T12:00:00.000Z");
const VENUES = deletedNote({ title: "Venue shortlist", type: "Project" });
const TEXT = [
	"---",
	"type: Project",
	"---",
	"# Venue shortlist",
	"",
	"Three rooms, see [[budget|the budget]] and [the map](https://maps.test/x).",
	"",
	"![Floor plan](attachments/plan.png) ![Sketch](images/sketch.png)",
].join("\n");

function appActions(partial: Partial<RestoreActions> = {}): RestoreActions {
	return {
		vaultPath: "https://front.test",
		reloadVault: vi
			.fn()
			.mockResolvedValue([
				makeEntry({ path: VENUES.path, title: VENUES.title }),
			]),
		reloadFolders: vi.fn().mockResolvedValue([]),
		onSelect: vi.fn(),
		onOpenNote: vi.fn(),
		onToast: vi.fn(),
		...partial,
	};
}

function renderPane(note: DeletedNote | null, app = appActions()) {
	if (note) showDeletedNote(note);
	return { app, ...render(<DeletedNotePane app={app} locale="en" />) };
}

function answerText() {
	return answerHistory({ read: vi.fn().mockResolvedValue(TEXT) });
}

function restoreButton(): HTMLElement {
	return screen.getByRole("button", { name: "Restore" });
}

/** Presses "Restore" and waits until the app says how it went. */
async function restore(app: RestoreActions): Promise<void> {
	fireEvent.click(restoreButton());
	await vi.waitFor(() => expect(app.onToast).toHaveBeenCalled());
}

beforeEach(async () => {
	vi.clearAllMocks();
	vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
	vi.mocked(resolveRemoteAttachmentUrl).mockResolvedValue("blob:plan");
	await openOwnVault();
});

afterEach(async () => {
	vi.useRealTimers();
	await leaveOwnVault();
});

describe("a deleted note in the editor's place", () => {
	it("leaves the editor alone while none is chosen", () => {
		answerText();
		const { container } = renderPane(null);
		expect(container).toBeEmptyDOMElement();
	});

	it("shows what the note said, who deleted it and when", async () => {
		const { read } = answerText();
		renderPane(VENUES);
		expect(
			await screen.findByRole("heading", { name: "Venue shortlist" }),
		).toBeVisible();
		expect(screen.getByText("Deleted by you on December 26")).toBeVisible();
		expect(screen.getByText("Project")).toBeVisible();
		expect(screen.getByText("venue-shortlist")).toBeVisible();
		expect(screen.queryByText(/type: Project/)).toBeNull();
		expect(read).toHaveBeenCalledWith(VENUES.path, VENUES.checkpoint);
	});

	it("opens links to the web in a new tab, and no other note", async () => {
		answerText();
		renderPane(VENUES);
		const map = await screen.findByRole("link", { name: "the map" });
		expect(map).toHaveAttribute("href", "https://maps.test/x");
		expect(map).toHaveAttribute("target", "_blank");
		expect(screen.getByText("the budget")).toBeVisible();
		expect(screen.getAllByRole("link")).toHaveLength(1);
	});

	it("shows the vault's pictures, and the name of one it can't find", async () => {
		answerText();
		renderPane(VENUES);
		const plan = await screen.findByRole("img", { name: "Floor plan" });
		expect(plan).toHaveAttribute("src", "blob:plan");
		expect(await screen.findByText("Sketch")).toBeVisible();
		expect(screen.getAllByRole("img")).toHaveLength(1);
	});

	it("shows the vault's drawings", async () => {
		const drawing = "data:image/svg+xml;base64,PHN2Zy8+";
		vi.mocked(resolveRemoteAttachmentUrl).mockResolvedValue(drawing);
		answerText();
		renderPane(VENUES);

		const plan = await screen.findByRole("img", { name: "Floor plan" });
		expect(plan).toHaveAttribute("src", drawing);
	});

	it("names a picture that can't be loaded", async () => {
		vi.mocked(resolveRemoteAttachmentUrl).mockResolvedValue("data:,");
		answerText();
		renderPane(VENUES);

		expect(await screen.findByText("Floor plan Sketch")).toBeVisible();
		expect(screen.queryByRole("img")).toBeNull();
	});

	it("can be asked for again after a failure", async () => {
		const read = vi
			.fn()
			.mockRejectedValueOnce(new Error("offline"))
			.mockResolvedValue(TEXT);
		answerHistory({ read });
		renderPane(VENUES);
		expect(
			await screen.findByText("The note couldn’t be loaded."),
		).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		expect(await screen.findByRole("heading")).toBeVisible();
	});

	it("shows the next one when the list chooses it", async () => {
		const { read } = answerText();
		renderPane(VENUES);
		await screen.findByRole("heading");
		read.mockResolvedValue("# Budget draft");
		act(() =>
			showDeletedNote(
				deletedNote({ path: "budget.md", title: "Budget draft" }),
			),
		);
		expect(
			await screen.findByRole("heading", { name: "Budget draft" }),
		).toBeVisible();
		expect(screen.getByText("Note")).toBeVisible();
	});

	it("has no bar of its own on a phone", async () => {
		answerText();
		onPhone("note");
		renderPane(VENUES);
		await screen.findByRole("heading");
		expect(screen.queryByText("venue-shortlist")).toBeNull();
		expect(restoreButton()).toBeVisible();
	});
});

describe("Restore", () => {
	it("opens the note in its folder and says where it is", async () => {
		const client = answerText();
		const { app } = renderPane(VENUES);
		await restore(app);
		expect(client.restore).toHaveBeenCalledWith(
			VENUES.path,
			VENUES.checkpoint,
			{ ifAbsent: true },
		);
		expect(app.onSelect).toHaveBeenCalledWith({
			kind: "folder",
			path: "workshops",
			rootPath: "https://front.test",
		});
		expect(app.reloadFolders).toHaveBeenCalled();
		expect(app.onOpenNote).toHaveBeenCalledWith(
			expect.objectContaining({ path: VENUES.path }),
		);
		expect(app.onToast).toHaveBeenCalledWith(
			"“Venue shortlist” is back in workshops",
		);
		expect(shownDeletedNote()).toBeNull();
		expect(trackEvent).toHaveBeenCalledWith("deleted_note_restored", {
			age_days: 2,
		});
	});

	it("opens the note as the list has it, without the vault's label", async () => {
		answerText();
		const workspace = workspaceIdentityFromVault({ label: "Own", path: "/" });
		const { app } = renderPane(
			VENUES,
			appActions({
				reloadVault: vi
					.fn()
					.mockResolvedValue([makeEntry({ path: VENUES.path, workspace })]),
			}),
		);
		await restore(app);
		expect(app.onOpenNote).toHaveBeenCalledWith(
			expect.objectContaining({ path: VENUES.path, workspace: undefined }),
		);
	});

	it("opens a note at the top of the vault there", async () => {
		const budget = deletedNote({ path: "budget.md", title: "Budget draft" });
		answerHistory({});
		const { app } = renderPane(budget);
		await restore(app);
		expect(app.onSelect).toHaveBeenCalledWith({
			kind: "folder",
			path: "",
			rootPath: "https://front.test",
		});
		expect(app.onToast).toHaveBeenCalledWith("“Budget draft” is back");
	});

	it("reads the vault once more when the first answer is from before", async () => {
		answerText();
		const reloadVault = vi
			.fn()
			.mockResolvedValueOnce([])
			.mockResolvedValue([makeEntry({ path: VENUES.path })]);
		const { app } = renderPane(VENUES, appActions({ reloadVault }));
		await restore(app);
		expect(reloadVault).toHaveBeenCalledTimes(2);
		expect(app.onOpenNote).toHaveBeenCalledOnce();
	});

	it("changes nothing when another note is in its place", async () => {
		const client = answerText();
		client.restore.mockRejectedValueOnce(
			new RemoteError(409, `${VENUES.path} already exists`),
		);
		const { app } = renderPane(VENUES);
		await restore(app);
		expect(app.onToast).toHaveBeenCalledWith({
			text: "There is a note in its place now, so “Venue shortlist” wasn’t restored.",
		});
		expect(app.onSelect).not.toHaveBeenCalled();
		expect(shownDeletedNote()).toEqual(VENUES);
	});

	it("can be tried again after a failure", async () => {
		const client = answerText();
		client.restore.mockRejectedValueOnce(new Error("offline"));
		const { app } = renderPane(VENUES);
		await restore(app);
		expect(app.onToast).toHaveBeenCalledWith({
			text: "“Venue shortlist” couldn’t be restored. Try again.",
		});
		expect(shownDeletedNote()).toEqual(VENUES);
		await vi.waitFor(() => expect(restoreButton()).toBeEnabled());
		fireEvent.click(restoreButton());
		await vi.waitFor(() => expect(app.onOpenNote).toHaveBeenCalled());
	});

	it("runs once, however often it is pressed", async () => {
		const client = answerText();
		const { app } = renderPane(VENUES);
		fireEvent.click(restoreButton());
		expect(restoreButton()).toBeDisabled();
		fireEvent.click(restoreButton());
		await vi.waitFor(() => expect(app.onToast).toHaveBeenCalled());
		expect(client.restore).toHaveBeenCalledOnce();
	});
});
