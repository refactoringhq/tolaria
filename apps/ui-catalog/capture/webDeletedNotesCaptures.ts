import {
	type APIRequestContext,
	type Browser,
	expect,
	type Page,
} from "@playwright/test";
import {
	askToDelete,
	deletedRow,
	openDeletedNotes,
	toast,
} from "../../web/tests/deletedNotes.ts";
import { GRANTEE } from "../../web/tests/shareFront.ts";
import { deleteNotes, openAmongOnly, writeNotes } from "./captureVault.ts";
import {
	type CaptureContext,
	OPEN_MS,
	type WebStage,
	waitForNoteHeading,
} from "./webStage.ts";

/**
 * A note deleted on Tolaria Web (TOL-642): the question, "Undo", and the list "Recently deleted"
 * with a note to read and to restore.
 */

const VENUE = {
	path: "workshops/venue-shortlist.md",
	type: "Note",
	title: "Venue shortlist",
	text: `Four rooms in Lisbon, with price per day and what was wrong with each. Casa do Rio won.

- Casa do Rio: light on two sides, seats sixteen, lunch next door
- Rua Augusta studio: good price, no elevator
- LX Factory loft: too loud in the afternoon
- Hotel meeting room: free coffee, no windows`,
};
const RETRO = {
	path: "projects/autumn-workshop-retro.md",
	type: "Project",
	title: "Autumn workshop retro",
	text: "What worked, what dragged, and what to drop next time. Most of it ended up in the spring plan.",
};
const OFFSITE = {
	path: "ideas-for-the-team-offsite.md",
	type: "Note",
	title: "Ideas for the team offsite",
	text: "One day, no laptops. A walk in the morning and one long conversation after lunch.",
};
const REMAINING = [
	{
		path: "workshops/spring-workshop-plan.md",
		type: "Project",
		title: "Spring workshop plan",
		text: `Two days in Lisbon for twelve team leads, 14 and 15 April. Fewer slides than last year and more practice in pairs.

## What people should leave with

- A weekly planning session they can run on their own
- One difficult conversation rehearsed with a partner
- A plan for their first month back`,
	},
	{
		path: "workshops/participant-questionnaire.md",
		type: "Note",
		title: "Participant questionnaire",
		text: "Six short questions to send two weeks before the workshop. Answers go straight into the plan for day one, so keep them brief.",
	},
	{
		path: "workshops/exercise-cards.md",
		type: "Note",
		title: "Exercise cards",
		text: "Twelve cards, one situation each. People draw a card in pairs, talk it through for ten minutes, then swap roles.",
	},
];
const NOTES = new Map(
	[VENUE, RETRO, OFFSITE, ...REMAINING].map(({ path, type, title, text }) => [
		path,
		`---\ntype: ${type}\n---\n\n# ${title}\n\n${text}\n`,
	]),
);

interface Scene {
	stage: WebStage;
	browser: Browser;
	request: APIRequestContext;
	ctx: CaptureContext;
}

/** One note deleted by the owner, the next by somebody who can edit the vault. */
async function deleteTwoBefore(scene: Scene): Promise<void> {
	const { stage, browser, request, ctx } = scene;
	stage.front.share(GRANTEE, "*", "editor");
	const member = await stage.openActorPage({ browser, user: GRANTEE, ctx });
	await deleteNotes(request, [OFFSITE.path]);
	await deleteNotes(member.request, [RETRO.path], "/vaults/v_e2e");
	await member.close();
}

/** With nothing under the pointer: no highlighted row and no tooltip, which a phone never shows. */
async function snapAtRest(page: Page, key: string, { stage, ctx }: Scene) {
	await page.mouse.move(0, 0);
	await stage.snap(page, key, ctx);
}

async function captureEmptyList(page: Page, scene: Scene) {
	await openDeletedNotes(page);
	await expect(page.getByTestId("deleted-notes-list")).toContainText(
		"Nothing deleted in the last 12 months",
	);
	await snapAtRest(page, "delete.empty", scene);
}

async function captureDeletion(page: Page, scene: Scene) {
	const question = await askToDelete(page);
	await snapAtRest(page, "delete.confirm", scene);
	await question.getByRole("button", { name: "Delete note" }).click();
	await expect(toast(page).getByRole("button", { name: "Undo" })).toBeVisible({
		timeout: OPEN_MS,
	});
	await snapAtRest(page, "delete.undo", scene);
}

/** Later, without the toast. A phone shows the list first and then the note, a desktop both at once. */
async function captureRestoring(page: Page, scene: Scene) {
	await expect(toast(page)).toHaveCount(0, { timeout: OPEN_MS });
	await openDeletedNotes(page);
	const row = deletedRow(page, VENUE.title);
	await expect(row).toBeVisible({ timeout: OPEN_MS });
	const onPhone = scene.ctx.viewport === "phone";
	if (onPhone) await snapAtRest(page, "delete.recent", scene);
	await row.click();
	const preview = page.getByTestId("deleted-note");
	await expect(preview).toContainText("no elevator", { timeout: OPEN_MS });
	await snapAtRest(page, onPhone ? "delete.preview" : "delete.recent", scene);

	await preview.getByRole("button", { name: "Restore" }).click();
	await expect(toast(page)).toContainText("is back in", { timeout: OPEN_MS });
	await waitForNoteHeading(page, VENUE);
	await snapAtRest(page, "delete.restored", scene);
}

export async function captureDeletedNotes(
	stage: WebStage,
	browser: Browser,
	request: APIRequestContext,
	ctx: CaptureContext,
): Promise<void> {
	const scene = { stage, browser, request, ctx };
	await writeNotes(request, NOTES);
	const owners = { stage, browser, ctx, notes: NOTES, note: VENUE };
	const before = await openAmongOnly(owners);
	await captureEmptyList(before, scene);
	await before.close();

	await deleteTwoBefore(scene);
	const page = await openAmongOnly(owners);
	await captureDeletion(page, scene);
	await captureRestoring(page, scene);
	await page.close();
	await deleteNotes(
		request,
		[VENUE, ...REMAINING].map(({ path }) => path),
	);
}
