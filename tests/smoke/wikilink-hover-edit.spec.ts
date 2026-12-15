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
const SAVED_NOTE_CONTENT = `---\ntype: note\n---\n\n# ${HOVER_NOTE_TITLE}\n\nLeft context [[Note B]] middle context [[Note C]] right context\n`;
const SAVED_NOTE_WITH_INSERTION = `---\ntype: note\n---\n\n# ${HOVER_NOTE_TITLE}\n\nAdded Left context [[Note B]] middle context [[Note C]] right context\n`;

type FixtureNote = { page: Page; vaultPath: string };

type WikilinkCaretPlacement = "inside" | "after";

interface PlaceCaretRequest {
	placement: WikilinkCaretPlacement;
}

async function placeCaretOnWikilink(
	link: Locator,
	{ placement }: PlaceCaretRequest,
): Promise<void> {
	await link.evaluate((element, position) => {
		const selection = window.getSelection();
		if (!selection) throw new Error("Editor selection is unavailable");
		element.closest<HTMLElement>(".bn-editor")?.focus();
		const range = document.createRange();
		if (position === "inside") range.setStart(element, 0);
		else range.setStartAfter(element);
		range.collapse(true);
		selection.removeAllRanges();
		selection.addRange(range);
	}, placement);
}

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
			return saved;
		})
		.toBe(SAVED_NOTE_CONTENT);
}

async function insertTextAtNoteBodyStart(page: Page): Promise<void> {
	await page.locator(".bn-editor").evaluate((editor) => {
		const firstParagraph = editor.querySelector("p");
		const firstText = firstParagraph?.firstChild;
		if (!(firstText instanceof Text)) {
			throw new Error("Note body text is unavailable");
		}
		const selection = window.getSelection();
		if (!selection) throw new Error("Editor selection is unavailable");
		const range = document.createRange();
		range.setStart(firstText, 0);
		range.collapse(true);
		selection.removeAllRanges();
		selection.addRange(range);
		(editor as HTMLElement).focus();
	});
	await page.keyboard.type("Added ");
}

test("@smoke edit action appears on a hovered rich-editor wikilink", async ({
	page,
}) => {
	test.setTimeout(70_000);
	const vaultPath = createFixtureVaultCopy();
	try {
		await seedHoverEditNote({ page, vaultPath });
		const editor = page.locator(".bn-editor");
		const wikilink = editor
			.locator(".wikilink[data-target]")
			.filter({ hasText: "Alpha Project" });
		await expect(wikilink).toBeVisible();
		await wikilink.hover();
		await expect(page.getByRole("button", { name: "Edit link" })).toBeVisible({
			timeout: 1_000,
		});
	} finally {
		removeFixtureVaultCopy(vaultPath);
	}
});

test("@smoke keeps the edit action open while the pointer crosses the gap", async ({
	page,
}) => {
	test.setTimeout(70_000);
	const vaultPath = createFixtureVaultCopy();
	try {
		await seedHoverEditNote({ page, vaultPath });
		const editor = page.locator(".bn-editor");
		const link = editor
			.locator(".wikilink[data-target]")
			.filter({ hasText: "Alpha Project" });
		await link.hover();
		const action = page.getByRole("button", { name: "Edit link" });
		await expect(action).toBeVisible({ timeout: 1_000 });

		const linkBox = await link.boundingBox();
		const actionBox = await action.boundingBox();
		if (!linkBox || !actionBox)
			throw new Error("expected link and action bounds");
		const startX = linkBox.x + linkBox.width / 2;
		const startY = linkBox.y;
		const endX = actionBox.x + actionBox.width / 2;
		const endY = actionBox.y + actionBox.height;
		const gapSteps = 8;
		for (let step = 1; step <= gapSteps; step += 1) {
			const progress = step / (gapSteps + 1);
			await page.mouse.move(
				startX + (endX - startX) * progress,
				startY + (endY - startY) * progress,
			);
			await expect(action).toBeVisible();
		}
		await action.click();
		await expect(page.locator(".wikilink-menu")).toBeVisible();
	} finally {
		removeFixtureVaultCopy(vaultPath);
	}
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

		await page
			.getByTestId("note-list-container")
			.getByText("Note B", { exact: true })
			.click();
		await page
			.getByTestId("note-list-container")
			.getByText(HOVER_NOTE_TITLE, { exact: true })
			.click();
		await expectEditedNote(editor);
		await saveAndExpectSerializedNote({ page, vaultPath });
	} finally {
		removeFixtureVaultCopy(vaultPath);
	}
});

test("@smoke discards a hovered position after the document changes", async ({
	page,
}) => {
	test.setTimeout(70_000);
	const vaultPath = createFixtureVaultCopy();
	try {
		await seedHoverEditNote({ page, vaultPath });
		const editor = page.locator(".bn-editor");
		const hoveredLink = editor
			.locator(".wikilink")
			.filter({ hasText: "Alpha Project" });
		await hoveredLink.hover();
		await expect(page.getByRole("button", { name: "Edit link" })).toBeVisible();

		await insertTextAtNoteBodyStart(page);
		await expect(page.getByRole("button", { name: "Edit link" })).toBeHidden();
		await expect(editor).toContainText("Added Left context");

		const currentLink = editor
			.locator(".wikilink")
			.filter({ hasText: "Alpha Project" });
		await currentLink.hover();
		await page.getByRole("button", { name: "Edit link" }).click();
		await replaceHoveredTarget(page);
		await expectEditedNote(editor);
		await expect(editor).toContainText("Added Left context");
		await page.keyboard.press("Control+s");
		await expect
			.poll(async () => {
				return page.evaluate(
					async (notePath) => {
						const readNote = window.__mockHandlers?.get_note_content;
						return typeof readNote === "function"
							? readNote({ path: notePath })
							: null;
					},
					path.join(vaultPath, HOVER_NOTE_PATH),
				);
			})
			.toBe(SAVED_NOTE_WITH_INSERTION);
	} finally {
		removeFixtureVaultCopy(vaultPath);
	}
});

test("@smoke opens the edit picker from the keyboard inside or after a wikilink", async ({
	page,
}) => {
	test.setTimeout(70_000);
	const vaultPath = createFixtureVaultCopy();
	try {
		await seedHoverEditNote({ page, vaultPath });
		const firstLink = page
			.locator(".bn-editor .wikilink[data-target]")
			.filter({ hasText: "Note B" });
		for (const placement of ["inside", "after"] as const) {
			await placeCaretOnWikilink(firstLink, { placement });
			await page.keyboard.press("Control+Shift+K");
			await expect(page.locator(".wikilink-menu")).toBeVisible();
			await expect(
				page.locator(".wikilink-menu span.truncate").first(),
			).toHaveText("Note B");
			await page.keyboard.press("Escape");
			await expect(firstLink).toHaveText("Note B");
		}
	} finally {
		removeFixtureVaultCopy(vaultPath);
	}
});
