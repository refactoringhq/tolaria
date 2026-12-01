import {
	type APIRequestContext,
	expect,
	type Page,
	type TestInfo,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import { AiFront, VALID_KEY } from "./aiFront";

/**
 * TOL-423: a Tolaria Web user saves a model key on their account in Settings, asks the AI panel
 * a question that only two notes answer together, and gets an answer that names both as
 * wikilinks which open them. An invalid or removed key fails with a clear error and no answer.
 * The front's AI API is the stand-in of aiFront.ts; the vault server is the real one. Desktop
 * chromium only: the AI panel is a desktop-layout surface.
 */

const AUTH = { authorization: `Bearer ${COLLAB_TOKEN}` };
const SHOTS = process.env.TOLARIA_AI_CHAT_SHOTS;

test.describe.configure({ mode: "serial" });
// With TOLARIA_AI_CHAT_SHOTS set, the run also keeps screenshots and videos as proof.
test.use({ video: SHOTS ? "on" : "off" });

test.skip(
	({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
	"The AI panel needs the desktop layout; one browser is enough for its wiring.",
);

interface Note {
	path: string;
	title: string;
}

const created: Note[] = [];

async function deleteNote(request: APIRequestContext, note: Note): Promise<void> {
	const read = await request.get(`${REMOTE_URL}/v1/files/${note.path}`, {
		headers: AUTH,
	});
	expect(read.status(), `reading ${note.path} to delete it`).toBe(200);
	const deleted = await request.delete(`${REMOTE_URL}/v1/files/${note.path}`, {
		headers: { ...AUTH, "if-match": read.headers().etag ?? "" },
	});
	expect(deleted.status(), `deleting ${note.path}`).toBe(200);
}

test.afterEach(async ({ request }) => {
	for (const note of created.splice(0)) await deleteNote(request, note);
});

async function createNote(
	request: APIRequestContext,
	note: Note,
	body: string,
): Promise<void> {
	const response = await request.put(`${REMOTE_URL}/v1/files/${note.path}`, {
		headers: { ...AUTH, "if-none-match": "*" },
		data: `---\ntype: Note\n---\n# ${note.title}\n\n${body}\n`,
	});
	expect(response.status()).toBe(201);
	created.push(note);
}

/** Two notes of this test's own: one says when the launch is, the other who owns it. */
async function createLaunchNotes(request: APIRequestContext, testInfo: TestInfo) {
	const id = `${testInfo.retry}${Date.now().toString(36)}`;
	const plan = { path: `ai-chat/plan-${id}.md`, title: `Launch Plan ${id}` };
	const team = { path: `ai-chat/team-${id}.md`, title: `Launch Team ${id}` };
	await createNote(request, plan, "The beta launches on 14 March 2027, after the pricing review.");
	await createNote(request, team, "Maria Rossi owns the launch. Theo Lind runs the pricing review.");
	return { plan, team };
}

async function openShell(page: Page, front: AiFront): Promise<void> {
	await page.addInitScript((token) => {
		window.TOLARIA_REMOTE_URL = window.location.origin;
		window.TOLARIA_REMOTE_TOKEN = token;
	}, COLLAB_TOKEN);
	await front.install(page);
	await page.goto("/");
	await expect(page.getByTestId("note-list-container")).toBeVisible({
		timeout: 15_000,
	});
}

async function shot(page: Page, name: string): Promise<void> {
	if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function openAiSettings(page: Page) {
	await page.getByTestId("status-settings").click();
	const settings = page.getByTestId("account-ai-settings");
	await settings.scrollIntoViewIfNeeded();
	await expect(settings).toBeVisible();
	return settings;
}

async function saveKey(page: Page, key: string): Promise<void> {
	const settings = await openAiSettings(page);
	await settings.getByTestId("account-ai-key").fill(key);
	await settings.getByTestId("account-ai-save").click();
	await expect(settings.getByTestId("account-ai-status")).toContainText(
		`key ending in ${key.slice(-4)}`,
	);
	await expect(settings.getByTestId("account-ai-key")).toHaveValue("");
}

async function closeSettings(page: Page): Promise<void> {
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("settings-panel")).toBeHidden();
}

async function openNote(page: Page, note: Note): Promise<void> {
	await page
		.getByTestId("note-list-container")
		.getByText(note.title, { exact: true })
		.click();
	await expect(page.locator(".bn-editor h1").first()).toHaveText(note.title, {
		timeout: 10_000,
	});
}

interface Question {
	text: string;
	/** A note to reference: typed as `[[` and its title, then picked from the suggestions. */
	reference?: Note;
	after?: string;
}

async function ask(page: Page, { text, reference, after = "" }: Question) {
	const panel = page.getByTestId("ai-panel");
	if (!(await panel.isVisible()))
		await page.getByTestId("ai-workspace-floating-button").click();
	const input = page.getByTestId("agent-input");
	await input.click();
	await input.pressSequentially(text);
	if (reference) {
		await input.pressSequentially(` [[${reference.title}`);
		await page.keyboard.press("Enter");
		// The pick puts the caret after the chip on the next tick; typing before then lands early.
		await expect(input.getByTestId("inline-wikilink-chip")).toBeVisible();
		await expect(page.getByTestId("wikilink-menu")).toBeHidden();
		await page.keyboard.press("End");
		await input.pressSequentially(after);
	}
	await page.getByTestId("agent-send").click();
	return panel;
}

test("answers from two notes with wikilinks that open them", async ({
	page,
	request,
}, testInfo) => {
	const front = new AiFront();
	const { plan, team } = await createLaunchNotes(request, testInfo);
	await openShell(page, front);

	await saveKey(page, VALID_KEY);
	await shot(page, "settings-key-saved");
	await closeSettings(page);

	await openNote(page, plan);
	const panel = await ask(page, {
		text: "Who owns the launch in",
		reference: team,
		after: " and when is it?",
	});
	await expect(panel).toContainText("and when is it?");
	await expect(panel).toContainText("14 March 2027", { timeout: 15_000 });
	await expect(panel).toContainText("Maria Rossi");
	await expect(panel.getByRole("link", { name: plan.title })).toBeVisible();
	await shot(page, "grounded-answer");

	await panel.getByRole("link", { name: team.title }).last().click();
	await expect(page.locator(".bn-editor h1").first()).toHaveText(team.title, {
		timeout: 10_000,
	});
	await shot(page, "wikilink-opened");
});

test("an invalid key fails with a clear error and no answer", async ({
	page,
	request,
}, testInfo) => {
	const front = new AiFront();
	const { plan, team } = await createLaunchNotes(request, testInfo);
	await openShell(page, front);
	await saveKey(page, "sk-e2e-revoked-key-9999");
	await closeSettings(page);

	await openNote(page, plan);
	const panel = await ask(page, {
		text: "Who owns the launch in",
		reference: team,
		after: " and when is it?",
	});
	await expect(panel).toContainText("rejected the saved key", { timeout: 15_000 });
	await expect(panel).not.toContainText("Maria Rossi");
	await shot(page, "invalid-key-error");
});

test("a removed key fails before any request is made", async ({
	page,
	request,
}, testInfo) => {
	const front = new AiFront();
	const { plan } = await createLaunchNotes(request, testInfo);
	await openShell(page, front);
	await saveKey(page, VALID_KEY);
	const settings = page.getByTestId("account-ai-settings");
	await settings.getByRole("button", { name: "Remove" }).click();
	await expect(settings.getByTestId("account-ai-status")).toContainText(
		"No model key saved yet",
	);
	await closeSettings(page);

	await openNote(page, plan);
	const panel = await ask(page, { text: "When is the launch?" });
	await expect(panel).toContainText("No AI model key is saved", { timeout: 15_000 });
	expect(front.chatRequests).toBe(0);
	await shot(page, "removed-key-error");
});

test("desktop-only agent entry points stay hidden", async ({ page }) => {
	await openShell(page, new AiFront());
	const settings = await openAiSettings(page);
	const settingsPanel = page.getByTestId("settings-panel");
	await expect(settingsPanel.getByTestId("settings-default-ai-agent")).toHaveCount(0);
	await expect(settingsPanel.getByTestId("settings-copy-mcp-config")).toHaveCount(0);
	await expect(settingsPanel.getByRole("tab", { name: "Agents" })).toHaveCount(0);
	await expect(settings).toBeVisible();
	await closeSettings(page);

	await page.getByTestId("ai-workspace-floating-button").click();
	await page.getByTestId("ai-workspace-target-trigger").click();
	const menu = page.getByRole("menu");
	await expect(menu).toBeVisible();
	for (const agent of ["Claude Code", "Codex", "OpenCode", "Gemini"])
		await expect(menu.getByText(agent, { exact: false })).toHaveCount(0);
	await expect(page.getByTestId("ai-workspace-permission-trigger")).toHaveCount(0);
});
