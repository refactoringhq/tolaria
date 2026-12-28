import {
	type APIRequestContext,
	type Browser,
	expect,
	type Page,
} from "@playwright/test";
import {
	type FrontUser,
	GRANTEE,
	GUEST_USERS,
	OWNER,
} from "../../web/tests/shareFront.ts";
import {
	type CaptureContext,
	chooseSelectOption,
	createSeededNote,
	OPEN_MS,
	ownAddress,
	type SeededNote,
	sharedAddress,
	type WebStage,
	waitForNoteHeading,
} from "./webStage.ts";

/** What people see of someone else's vault, and the owner's side of it in the Share dialog. */

const [VAULT_VIEWER, NEWCOMER] = GUEST_USERS;
const GONE = { path: "catalog/old-launch-plan.md", title: "Old launch plan" };
/** Nobody has an account with this address, so whoever is invited here has to accept first. */
const NO_ACCOUNT_YET = "iris@example.com";

interface Scene {
	stage: WebStage;
	browser: Browser;
	note: SeededNote;
	ctx: CaptureContext;
}

function openAs(
	{ stage, browser, note, ctx }: Scene,
	user: FrontUser | null,
	address: string,
): Promise<Page> {
	return stage.openNote({ browser, user, ctx }, address, note);
}

async function openShareDialog(page: Page): Promise<void> {
	await page.getByTestId("share-note-button").click();
	await expect(page.getByTestId("share-dialog")).toBeVisible();
}

/** A guest's note, and where someone with shared notes but no vault starts. */
async function captureGuest(scene: Scene): Promise<void> {
	const { stage, note, ctx } = scene;
	stage.front.share(GRANTEE, note.path, "editor");
	stage.front.share(GRANTEE, "welcome.md", "viewer");
	const page = await openAs(scene, GRANTEE, sharedAddress(note));
	const ownBar =
		ctx.viewport === "phone" ? "phone-back-to-notes" : "account-button";
	await expect(page.getByTestId(ownBar)).toBeVisible();
	await stage.snap(page, "sharing.received", ctx);
	if (ctx.viewport === "tablet") return;

	await page.goto(`${sharedAddress(note)}&welcome=1`, { waitUntil: "load" });
	await waitForNoteHeading(page, note);
	await expect(page.getByText("You’re in.", { exact: false })).toBeVisible();
	await stage.snap(page, "invite.first-visit", ctx);

	await page.goto("/", { waitUntil: "load" });
	const rows = page.getByTestId("shared-notes-list").getByRole("option");
	await expect(rows).toHaveCount(2, { timeout: OPEN_MS });
	if (ctx.viewport === "desktop") await waitForNoteHeading(page, note);
	await stage.snap(page, "onboarding.no-vault", ctx);
}

/** Nothing shared yet, and a shared note that isn't there anymore. */
async function captureNothingToOpen(scene: Scene): Promise<void> {
	const { stage, browser, ctx } = scene;
	const page = await stage.openActorPage({ browser, user: NEWCOMER, ctx });
	await page.goto("/shared", { waitUntil: "load" });
	await expect(page.getByTestId("shared-start")).toContainText(
		"Nothing has been shared with you yet.",
		{ timeout: OPEN_MS },
	);
	await stage.snap(page, "sharing.nothing-shared", ctx);

	stage.front.share(NEWCOMER, GONE.path, "viewer");
	await page.goto(sharedAddress(GONE), { waitUntil: "load" });
	await expect(page.getByTestId("shared-note-gone")).toBeVisible({
		timeout: OPEN_MS,
	});
	await stage.snap(page, "sharing.note-gone", ctx);
}

/** A public link that may edit, then the same link for reading only. */
async function capturePublicLink(scene: Scene): Promise<void> {
	const { stage, note, ctx } = scene;
	const address = stage.front.openLinkTo(note.path, "editor");
	const page = await openAs(scene, null, address);
	await expect(page.getByTestId("link-visitor-pill")).toBeVisible();
	await stage.snap(page, "sharing.link-edit", ctx);

	stage.front.openLinkTo(note.path, "viewer");
	await page.reload({ waitUntil: "load" });
	await waitForNoteHeading(page, note);
	await expect(page.locator(".bn-editor")).toHaveAttribute(
		"contenteditable",
		"false",
		{ timeout: OPEN_MS },
	);
	await stage.snap(page, "sharing.link-view", ctx);
}

/** Someone who may read the whole vault looks at a note's earlier versions. */
async function captureViewerHistory(scene: Scene): Promise<void> {
	const { stage, note, ctx } = scene;
	stage.front.share(VAULT_VIEWER, "*", "viewer");
	const page = await openAs(scene, VAULT_VIEWER, sharedAddress(note));
	await page.getByTestId("breadcrumb-overflow-menu-trigger").click();
	await page.getByTestId("note-history-menu-item").click();
	await expect(page.getByTestId("note-history-drawer")).toBeVisible();
	await stage.snap(page, "sharing.viewer-history", ctx);
}

/** The only note a guest had is taken back while they read it. */
async function captureLostAccess(scene: Scene): Promise<void> {
	const { stage, note, ctx } = scene;
	await stage.front.reset();
	stage.front.share(GRANTEE, note.path, "editor");
	const guest = await openAs(scene, GRANTEE, sharedAddress(note));
	const owner = await openAs(scene, OWNER, ownAddress(note));
	await openShareDialog(owner);
	const row = owner
		.getByTestId("share-person")
		.filter({ hasText: GRANTEE.github });
	await row.getByTestId("share-person-remove").click();
	await expect(guest.getByTestId("access-revoked-dialog")).toBeVisible({
		timeout: OPEN_MS,
	});
	await stage.snap(guest, "sharing.link-revoked-live", ctx);
}

export async function captureSharedNotes(
	stage: WebStage,
	browser: Browser,
	request: APIRequestContext,
	ctx: CaptureContext,
): Promise<void> {
	const note = await createSeededNote(
		request,
		"launch-checklist",
		"Launch Checklist",
	);
	const scene = { stage, browser, note, ctx };
	await captureGuest(scene);
	await capturePublicLink(scene);
	if (ctx.viewport === "tablet") return;
	await captureNothingToOpen(scene);
	await captureViewerHistory(scene);
	await captureLostAccess(scene);
}

/** The Share dialog of a note: someone is invited to it, then it gets a public link. */
async function captureShareDialog(page: Page, scene: Scene): Promise<void> {
	const { stage, ctx } = scene;
	await openShareDialog(page);
	await page.getByTestId("share-invitee").fill(NO_ACCOUNT_YET);
	await stage.snap(page, "invite.compose", ctx);

	await page.getByTestId("share-invite").click();
	const invitation = page.getByTestId("share-invitation");
	await expect(invitation).toBeVisible();
	await stage.snap(page, "invite.sent", ctx);

	await invitation.getByTestId("share-invitation-menu").click();
	await expect(page.getByTestId("share-invitation-cancel")).toBeVisible();
	await stage.snap(page, "invite.waiting", ctx);
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("share-invitation-cancel")).toBeHidden();

	await chooseSelectOption(page, "share-link-role", "Can edit");
	await expect(page.getByTestId("share-link-url")).toBeVisible();
	await stage.snap(page, "sharing.enable-link", ctx);
}

/** All free guest places taken, and what one more member of the vault costs. */
async function captureSeatAndCapStates(
	page: Page,
	scene: Scene,
): Promise<void> {
	const { stage, note, ctx } = scene;
	const [last, ...guests] = [...GUEST_USERS].reverse();
	await stage.front.reset();
	stage.front.seedGuests(guests, note.path);
	await page.goto(ownAddress(note), { waitUntil: "load" });
	await waitForNoteHeading(page, note);
	await openShareDialog(page);
	await page.getByTestId("share-invitee").fill(last?.email ?? "");
	await page.getByTestId("share-invite").click();
	await expect(page.getByTestId("share-error")).toBeVisible();
	await stage.snap(page, "invite.guest-cap", ctx);

	await chooseSelectOption(page, "share-scope", "Entire vault");
	await page.getByTestId("share-invitee").fill(`@${GRANTEE.github}`);
	await page.getByTestId("share-invite").click();
	await expect(page.getByTestId("share-seat-confirmation")).toBeVisible();
	await stage.snap(page, "invite.vault-member", ctx);
}

export async function captureInvitations(
	stage: WebStage,
	browser: Browser,
	request: APIRequestContext,
	ctx: CaptureContext,
): Promise<void> {
	const note = await createSeededNote(
		request,
		"launch-checklist",
		"Launch Checklist",
	);
	const scene = { stage, browser, note, ctx };
	stage.front.share(GRANTEE, note.path, "editor");
	const page = await openAs(scene, OWNER, ownAddress(note));
	await captureShareDialog(page, scene);
	await captureSeatAndCapStates(page, scene);
}
