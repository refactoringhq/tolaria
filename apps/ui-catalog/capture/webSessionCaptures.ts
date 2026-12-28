import {
	type APIRequestContext,
	type Browser,
	expect,
	type Page,
} from "@playwright/test";
import { type FrontUser, GRANTEE, OWNER } from "../../web/tests/shareFront.ts";
import {
	type CaptureContext,
	createSeededNote,
	deleteSeededNote,
	OPEN_MS,
	ownAddress,
	sharedAddress,
	type WebStage,
} from "./webStage.ts";

/** A session that ends while somebody writes, up to the moment they are back. */

interface Scene {
	stage: WebStage;
	browser: Browser;
	request: APIRequestContext;
	ctx: CaptureContext;
}

interface Writer {
	page: Page;
	user: FrontUser;
}

/** The session runs out. The page notices when it has to connect again, so the connection goes, too. */
async function endSession(
	{ stage }: Scene,
	{ page, user }: Writer,
): Promise<void> {
	await page.locator(".bn-editor").getByText("Q1 release.").click();
	await page.keyboard.press("End");
	stage.front.endSession(user);
	stage.front.dropLiveConnections();
	await expect(page.getByTestId("session-dialog")).toBeVisible({
		timeout: OPEN_MS,
	});
}

/** They write on: the notice stays below, and what they wrote waits on the device. */
async function writeOn({ page }: Writer): Promise<void> {
	await page.getByRole("button", { name: "Not now" }).click();
	await expect(page.getByTestId("session-dialog")).toBeHidden();
	await page.keyboard.type(" Ada brings the demo on Thursday.");
	await expect(
		page.getByText("1 unsent").filter({ visible: true }).first(),
	).toBeVisible({ timeout: OPEN_MS });
}

/** Logs in through the notice, in the tab it opens. */
async function logInAgain({ page, user }: Writer): Promise<void> {
	const opened = page.context().waitForEvent("page");
	const notice = page.getByTestId("web-notice");
	await notice.getByRole("link", { name: "Log in again" }).click();
	const tab = await opened;
	await tab.getByRole("link", { name: user.email }).click();
	await expect(tab.getByRole("heading")).toHaveText("You’re logged in");
	await tab.close();
	await expect(page.getByText("You’re back. 1 change synced.")).toBeVisible({
		timeout: OPEN_MS,
	});
}

async function captureOwner(scene: Scene): Promise<void> {
	const { stage, browser, request, ctx } = scene;
	const note = await createSeededNote(request, "release-plan", "Release plan");
	const page = await stage.openNote(
		{ browser, user: OWNER, ctx },
		ownAddress(note),
		note,
	);
	const writer = { page, user: OWNER };
	await endSession(scene, writer);
	await stage.snap(page, "session.interrupted", ctx);
	await writeOn(writer);
	await stage.snap(page, "session.writing-on", ctx);
	await logInAgain(writer);
	await stage.snap(page, "session.resumed", ctx);
	await deleteSeededNote(request, note, "demo on Thursday.");
}

async function captureMember(scene: Scene): Promise<void> {
	const { stage, browser, request, ctx } = scene;
	const note = await createSeededNote(
		request,
		"launch-checklist",
		"Launch Checklist",
	);
	stage.front.share(GRANTEE, "*", "editor");
	const page = await stage.openNote(
		{ browser, user: GRANTEE, ctx },
		sharedAddress(note),
		note,
	);
	await endSession(scene, { page, user: GRANTEE });
	await stage.snap(page, "session.member", ctx);
	await deleteSeededNote(request, note, "Q1 release.");
}

export async function captureSessionEnd(
	stage: WebStage,
	browser: Browser,
	request: APIRequestContext,
	ctx: CaptureContext,
): Promise<void> {
	const scene = { stage, browser, request, ctx };
	await captureOwner(scene);
	await captureMember(scene);
}
