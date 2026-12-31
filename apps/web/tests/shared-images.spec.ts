import {
	type APIRequestContext,
	expect,
	type Locator,
	type Page,
	type TestInfo,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import { putCaretBehind } from "./caret";
import { toast } from "./deletedNotes";
import { closeHostedPages, hostedPage } from "./hostedPage";
import {
	expectNoteOpen,
	expectReadOnly,
	OPEN_MS,
	openNote,
	ownAddress,
	sharedAddress,
	typeAtLine,
} from "./sharedNote";
import { GRANTEE, OWNER, ShareFront } from "./shareFront";
import {
	LINE,
	noteContent,
	rewriteNote,
	shot,
	type VaultNote,
	VaultNotes,
} from "./vaultNotes";
import { bring, drawing, type PictureFile, screenshot } from "./vaultPictures";

/**
 * TOL-659: whoever can open a shared note sees the pictures its owner put into it, and no other
 * file of the vault. The page has the policy of the hosted front, and the vault's own server
 * decides about each picture.
 */

test.describe.configure({ mode: "serial" });

const HOTEL = screenshot("hotel.png", [94, 129, 172]);
const ROUTE = drawing("route.svg");
const SALARIES = screenshot("salaries.png", [191, 97, 106]);
const UNAVAILABLE = "This image can’t be shown.";
const FILES_REFUSED =
	"Only people who can edit the whole vault can add images and other files.";

let front: ShareFront;
const notes = new VaultNotes();

test.beforeAll(async ({ baseURL }) => {
	front = new ShareFront({
		previewUrl: baseURL ?? "",
		remoteUrl: REMOTE_URL,
		token: COLLAB_TOKEN,
	});
	await front.start();
});

test.afterAll(async () => {
	await front.stop();
});

test.afterEach(async ({ browser, request }) => {
	await closeHostedPages(browser);
	await notes.deleteAll(request);
	await front.reset();
});

/** A note with these pictures, written by its owner and shared for editing. */
async function noteWith(
	request: APIRequestContext,
	testInfo: TestInfo,
	pictures: readonly PictureFile[],
): Promise<VaultNote> {
	const note = await notes.create(request, testInfo, "trip");
	const lines: string[] = [];
	for (const picture of pictures) {
		const path = await notes.addPicture(request, testInfo, picture);
		lines.push(`![${picture.name}](${path})\n`);
	}
	await rewriteNote(request, note, (text) => `${text}\n${lines.join("\n")}`);
	front.share(GRANTEE, note.path, "editor");
	return note;
}

function pictureIn(page: Page, { name }: PictureFile): Locator {
	return page.locator(`.bn-editor img[alt="${name}"]`);
}

/**
 * It is there, and the browser has it. Its shape tells: WebKit gives the size of a drawing as it is
 * on the page, and a picture that didn't come has none.
 */
async function expectShown(page: Page, picture: PictureFile): Promise<void> {
	const image = pictureIn(page, picture);
	await expect(image).toBeVisible({ timeout: OPEN_MS });
	const shape = () =>
		image.evaluate(
			(img: HTMLImageElement) => img.naturalWidth / img.naturalHeight,
		);
	await expect.poll(shape, { timeout: OPEN_MS }).toBeCloseTo(480 / 200, 1);
}

/** The panel is in its place, with what the picture is called. */
async function expectNotShown(page: Page, picture: PictureFile): Promise<void> {
	const panel = page.getByTestId("missing-image");
	await expect(panel).toHaveText(`${picture.name}${UNAVAILABLE}`, {
		timeout: OPEN_MS,
	});
	await expect(pictureIn(page, picture)).toBeHidden();
	const { overflow } = await page.evaluate(() => ({
		overflow:
			document.documentElement.scrollWidth -
			document.documentElement.clientWidth,
	}));
	expect(overflow).toBe(0);
}

/** Asks for the file itself, past what the page shows. */
async function expectClosed(page: Page, path: string): Promise<void> {
	const { pathname } = new URL(page.url());
	const answer = await page.request.get(`${pathname}v1/files/${path}`);
	expect([403, 404]).toContain(answer.status());
}

async function expectSaved(
	request: APIRequestContext,
	note: VaultNote,
	text: string,
): Promise<void> {
	await expect
		.poll(() => noteContent(request, note), { timeout: OPEN_MS })
		.toContain(text);
}

async function putCursorAtLine(page: Page): Promise<void> {
	await putCaretBehind(
		page.locator(".bn-editor .bn-inline-content", { hasText: LINE }),
	);
}

test("everyone who can open a note sees its pictures, until the link is off", async ({
	browser,
	request,
}, testInfo) => {
	const note = await noteWith(request, testInfo, [HOTEL, ROUTE]);
	const address = front.openLinkTo(note.path, "viewer");
	const owner = await hostedPage({ browser, testInfo, front, user: OWNER });
	const guest = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	const visitor = await hostedPage({ browser, testInfo, front, user: null });

	await openNote(owner, ownAddress(note), note);
	await openNote(guest, sharedAddress(note), note);
	await openNote(visitor, address, note);
	for (const page of [owner, guest, visitor]) {
		await expectShown(page, HOTEL);
		await expectShown(page, ROUTE);
		await expect(page.getByTestId("missing-image")).toHaveCount(0);
	}
	await shot(guest, testInfo, "guest-sees-pictures");
	await shot(visitor, testInfo, "visitor-sees-pictures");

	const [, path = ""] =
		/\((attachments\/[^)]+)\)/u.exec(await noteContent(request, note)) ?? [];
	await front.closeLinkTo(note.path);
	await expectClosed(visitor, path);
});

test("a guest who writes the address of another picture gets nothing but a panel", async ({
	browser,
	request,
}, testInfo) => {
	const salaries = await notes.addPicture(request, testInfo, SALARIES);
	const note = await noteWith(request, testInfo, [HOTEL]);
	const address = front.openLinkTo(note.path, "viewer");
	const guest = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	await openNote(guest, sharedAddress(note), note);
	await expectShown(guest, HOTEL);

	await putCursorAtLine(guest);
	await bring(guest, "paste", { text: `![${SALARIES.name}](${salaries})` });
	await expectNotShown(guest, SALARIES);
	await expectSaved(request, note, `(${salaries})`);

	// The owner sees it, and corrects something else in the note.
	const owner = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(owner, ownAddress(note), note);
	await expectShown(owner, SALARIES);
	await typeAtLine(owner, " Corrected.");
	await expectSaved(request, note, `${LINE} Corrected.`);

	await guest.reload({ waitUntil: "load" });
	await expectNoteOpen(guest, note);
	await expectShown(guest, HOTEL);
	await expectNotShown(guest, SALARIES);
	await expectClosed(guest, salaries);
	await shot(guest, testInfo, "guest-sees-panel");

	const visitor = await hostedPage({ browser, testInfo, front, user: null });
	await openNote(visitor, address, note);
	await expectReadOnly(visitor);
	await expectNotShown(visitor, SALARIES);
	await expectClosed(visitor, salaries);
});

test("a picture its owner adds appears for those who have the note open", async ({
	browser,
	request,
}, testInfo) => {
	const note = await noteWith(request, testInfo, []);
	const guest = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	await openNote(guest, sharedAddress(note), note);
	const owner = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(owner, ownAddress(note), note);
	const upload = owner.waitForResponse(
		(response) =>
			response.request().method() === "PUT" &&
			response.url().includes("/v1/files/attachments/"),
	);

	await putCursorAtLine(owner);
	await bring(owner, "paste", { file: HOTEL });
	const { path } = (await (await upload).json()) as { path: string };
	notes.changed({ path, title: HOTEL.name });

	const image = guest.locator(".bn-editor img.bn-visual-media");
	await expect(image).toBeVisible({ timeout: OPEN_MS });
	await expect
		.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth), {
			timeout: OPEN_MS,
		})
		.toBe(480);
	await expect(guest.getByTestId("missing-image")).toHaveCount(0);

	await expectSaved(request, note, `(${path})`);
	await guest.reload({ waitUntil: "load" });
	await expectNoteOpen(guest, note);
	await expect(image).toBeVisible({ timeout: OPEN_MS });
});

test("a guest who adds a picture is told who can, and nothing is sent", async ({
	browser,
	request,
}, testInfo) => {
	const note = await noteWith(request, testInfo, []);
	const guest = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	const sent: string[] = [];
	guest.on("request", (asked) => {
		if (asked.url().includes("/attachments")) sent.push(asked.url());
	});
	await openNote(guest, sharedAddress(note), note);
	const before = await guest.locator(".bn-editor .bn-block").count();

	for (const how of ["paste", "drop"] as const) {
		await putCursorAtLine(guest);
		await bring(guest, how, { file: HOTEL });
		await expect(toast(guest)).toContainText(FILES_REFUSED);
		if (how === "paste") await shot(guest, testInfo, "guest-adds-picture");
		await expect(toast(guest)).toHaveCount(0, { timeout: OPEN_MS });
	}

	await typeAtLine(guest, " Still here.");
	await expectSaved(request, note, `${LINE} Still here.`);
	expect(await guest.locator(".bn-editor .bn-block").count()).toBe(before);
	expect(await noteContent(request, note)).not.toContain("![");
	expect(sent).toEqual([]);
});
