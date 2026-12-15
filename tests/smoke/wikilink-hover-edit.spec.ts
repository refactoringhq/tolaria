import path from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import {
	createFixtureVaultCopy,
	openFixtureVaultDesktopHarness,
	removeFixtureVaultCopy,
} from "../helpers/fixtureVault";

const HOVER_NOTE_TITLE = "Hover Link Edit QA";
const HOVER_NOTE_PATH = path.join("note", "hover-link-edit-qa.md");
const NOTE_CONTENT = `---\ntype: note\n---\n\n# ${HOVER_NOTE_TITLE}\n\nLeft context [[Note B]] middle context [[Alpha Project]] right context\n`;
const SAVED_CONTENT = [
	"Left context",
	"[[Note B]]",
	"middle context",
	"[[Note C]]",
	"right context",
];

type FixtureNote = { page: Page; vaultPath: string };

async function seedHoverEditNote({
	page,
	vaultPath,
}: FixtureNote): Promise<void> {
	await openFixtureVaultDesktopHarness(page, vaultPath, {
		expectedReadyTitle: "Note B",
	});
	await page.evaluate(
		async ({ content, notePath }) => {
			const createNote = window.__mockHandlers?.create_note_content;
			if (typeof createNote !== "function") {
				throw new Error("Fixture create-note handler is unavailable");
			}
			await createNote({ path: notePath, content });
		},
		{
			content: NOTE_CONTENT,
			notePath: path.join(vaultPath, HOVER_NOTE_PATH),
		},
	);
	await openFixtureVaultDesktopHarness(page, vaultPath, {
		expectedReadyTitle: HOVER_NOTE_TITLE,
	});
	await page
		.getByTestId("note-list-container")
		.getByText(HOVER_NOTE_TITLE, { exact: true })
		.click();
}

async function replaceHoveredTarget(page: Page): Promise<void> {
	for (let index = 0; index < "Alpha Project".length; index += 1) {
		await page.keyboard.press("Backspace");
	}
	await page.keyboard.type("Note C");
	await expect(page.locator(".wikilink-menu span.truncate").first()).toHaveText(
		"Note C",
	);
	await page.keyboard.press("Enter");
}

async function expectEditedNote(editor: Locator): Promise<void> {
	await expect(
		editor.locator(".wikilink").filter({ hasText: "Note B" }),
	).toHaveText("Note B");
	await expect(
		editor.locator(".wikilink").filter({ hasText: "Note C" }),
	).toHaveText("Note C");
	for (const text of ["Left context", "middle context", "right context"]) {
		await expect(editor).toContainText(text);
	}
}

async function saveAndExpectSerializedNote({ page, vaultPath }: FixtureNote) {
	await page.keyboard.press("Control+s");
	await expect
		.poll(async () => {
			const saved = await page.evaluate(
				async (notePath) => {
					const readNote = window.__mockHandlers?.get_note_content;
					return typeof readNote === "function"
						? readNote({ path: notePath })
						: null;
				},
				path.join(vaultPath, HOVER_NOTE_PATH),
			);
			return (
				typeof saved === "string" &&
				SAVED_CONTENT.every((part) => saved.includes(part))
			);
		})
		.toBe(true);
}

async function gotoApp(page: Page): Promise<void> {
	for (let attempt = 0; attempt < 4; attempt += 1) {
		try {
			await page.goto("/", { waitUntil: "domcontentloaded", timeout: 15_000 });
			return;
		} catch (error) {
			if (attempt === 3) throw error;
			await page.waitForTimeout(250);
		}
	}
}

test("@smoke edit action appears on a hovered rich-editor wikilink", async ({
	page,
}) => {
	test.setTimeout(70_000);
	await page.route("**/api/vault/ping", (route) =>
		route.fulfill({ status: 503 }),
	);
	await gotoApp(page);
	await page.getByRole("button", { name: /All Notes/ }).click({ force: true });
	const noteList = page.getByTestId("note-list-container");
	await expect(noteList).toBeVisible({ timeout: 30_000 });
	await noteList
		.getByText("Grow Newsletter", { exact: true })
		.click({ force: true });
	const editor = page.locator(".bn-editor");
	await expect(editor).toBeVisible({ timeout: 5_000 });
	const wikilink = editor.locator(".wikilink[data-target]").first();
	await expect(wikilink).toBeVisible({ timeout: 5_000 });
	await wikilink.hover();
	await expect(page.getByRole("button", { name: "Edit link" })).toBeVisible({
		timeout: 1_000,
	});
});

test("@smoke edits the hovered link and saves its surrounding note content", async ({
	page,
}) => {
	test.setTimeout(70_000);
	const vaultPath = createFixtureVaultCopy();
	try {
		await seedHoverEditNote({ page, vaultPath });
		const editor = page.locator(".bn-editor");
		await expect(editor.locator(".wikilink[data-target]")).toHaveCount(2);
		const firstLink = editor.locator(".wikilink").filter({ hasText: "Note B" });
		const hoveredLink = editor
			.locator(".wikilink")
			.filter({ hasText: "Alpha Project" });
		await expect(firstLink).toHaveText("Note B");
		await expect(hoveredLink).toHaveText("Alpha Project");
		await hoveredLink.hover();
		await page.getByRole("button", { name: "Edit link" }).click();

		await replaceHoveredTarget(page);
		await expectEditedNote(editor);
		await saveAndExpectSerializedNote({ page, vaultPath });

		await page
			.getByTestId("note-list-container")
			.getByText("Note B", { exact: true })
			.click();
		await page
			.getByTestId("note-list-container")
			.getByText(HOVER_NOTE_TITLE, { exact: true })
			.click();
		await expectEditedNote(editor);
	} finally {
		removeFixtureVaultCopy(vaultPath);
	}
});
