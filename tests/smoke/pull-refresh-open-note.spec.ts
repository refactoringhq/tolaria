import path from "node:path";
import {
	expect,
	type Page,
	type PlaywrightTestArgs,
	test,
	type TestInfo,
} from "@playwright/test";
import {
	createFixtureVaultCopy,
	openFixtureVaultDesktopHarness,
	removeFixtureVaultCopy,
} from "../helpers/fixtureVault";
import { executeCommand, openCommandPalette } from "./helpers";

let tempVaultDir: string;

interface EditorSwapProbeWindow {
	__editorSwapEvents?: string[];
}

async function openNote(page: Page, title: string) {
	const noteList = page.getByTestId("note-list-container");
	await noteList.getByText(title, { exact: true }).click();
}

/** Writes a note through the dev server's vault API, standing in for the pulled change on disk. */
async function writeVaultNote(page: Page, notePath: string, content: string) {
	const response = await page.request.post("/api/vault/save", {
		data: { path: notePath, content },
	});
	expect(response.ok()).toBe(true);
}

async function readVaultNote(page: Page, notePath: string): Promise<string> {
	const response = await page.request.get(
		`/api/vault/content?path=${encodeURIComponent(notePath)}`,
	);
	const { content } = (await response.json()) as { content: string };
	return content;
}

async function stubUpdatedPull(page: Page, updatedFile: string) {
	await page.evaluate((filePath) => {
		const handlers = window.__mockHandlers;
		if (!handlers)
			throw new Error("Fixture vault command handlers are unavailable");
		handlers.git_pull = () => ({
			status: "updated",
			message: "Pulled 1 update from remote",
			updatedFiles: [filePath],
			conflictFiles: [],
		});
	}, updatedFile);
}

async function pullFromRemote(page: Page) {
	await openCommandPalette(page);
	await executeCommand(page, "Pull from Remote");
}

async function triggerPullCommand(page: Page) {
	await page.evaluate(() => {
		window.__laputaTest?.dispatchAppCommand?.("vault-pull");
	});
}

async function installEditorSwapProbe(page: Page) {
	await page.evaluate(() => {
		const probeWindow = window as typeof window & EditorSwapProbeWindow;
		probeWindow.__editorSwapEvents = [];
		window.addEventListener("laputa:editor-tab-swapped", (event) => {
			const customEvent = event as CustomEvent<{ path?: string }>;
			probeWindow.__editorSwapEvents?.push(customEvent.detail?.path ?? "");
		});
	});
}

async function readEditorSwapCount(page: Page): Promise<number> {
	return page.evaluate(() => {
		const probeWindow = window as typeof window & EditorSwapProbeWindow;
		return probeWindow.__editorSwapEvents?.length ?? 0;
	});
}

async function placeCaretAtEndOfBlock(page: Page, blockIndex: number) {
	const block = page.locator(".bn-block-content").nth(blockIndex);
	await expect(block).toBeVisible({ timeout: 5_000 });

	const placed = await block.evaluate((element) => {
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
		let lastTextNode: Text | null = null;
		while (walker.nextNode()) {
			if (walker.currentNode.textContent)
				lastTextNode = walker.currentNode as Text;
		}
		if (!lastTextNode) return false;

		const range = document.createRange();
		range.setStart(lastTextNode, lastTextNode.textContent?.length ?? 0);
		range.collapse(true);
		const selection = window.getSelection();
		selection?.removeAllRanges();
		selection?.addRange(range);
		document.dispatchEvent(new Event("selectionchange"));
		return true;
	});

	expect(placed).toBe(true);
}

async function expectEditorFocused(page: Page): Promise<void> {
	await expect
		.poll(
			async () =>
				page.evaluate(() => {
					const active = document.activeElement as HTMLElement | null;
					return Boolean(
						active?.isContentEditable ||
							active?.closest('[contenteditable="true"]'),
					);
				}),
			{ timeout: 5_000 },
		)
		.toBe(true);
}

async function activeSelectionBlockType(page: Page): Promise<string | null> {
	return page.evaluate(
		() =>
			window
				.getSelection()
				?.anchorNode?.parentElement?.closest(".bn-block-content")
				?.getAttribute("data-content-type") ?? null,
	);
}

async function activeSelectionText(page: Page): Promise<string | null> {
	return page.evaluate(
		() => window.getSelection()?.anchorNode?.textContent ?? null,
	);
}

async function readEditorScrollTop(page: Page): Promise<number> {
	return page
		.locator(".editor-scroll-area")
		.evaluate((element) => element.scrollTop);
}

function makeLongNoteBody(paragraphCount: number): string {
	return Array.from(
		{ length: paragraphCount },
		(_, index) => `Pull refresh paragraph ${index + 1}.`,
	).join("\n\n");
}

const FRONTMATTER_ONLY_PARAGRAPH_COUNT = 80;
const FRONTMATTER_ONLY_NOTE_CONTENT = `---
Is A: Note
Status: Active
---

# Note B

${makeLongNoteBody(FRONTMATTER_ONLY_PARAGRAPH_COUNT)}
`;

async function openPullRefreshFixtureVault(
	{ page }: PlaywrightTestArgs,
	testInfo: TestInfo,
): Promise<void> {
	testInfo.setTimeout(60_000);
	tempVaultDir = createFixtureVaultCopy();
	if (testInfo.title.includes("frontmatter-only pull")) {
		await writeVaultNote(
			page,
			path.join(tempVaultDir, "note", "note-b.md"),
			FRONTMATTER_ONLY_NOTE_CONTENT,
		);
	}
	await openFixtureVaultDesktopHarness(page, tempVaultDir);
	await page.setViewportSize({ width: 1600, height: 900 });
}

async function successfulPullRefreshesOpenEditor({ page }: PlaywrightTestArgs): Promise<void> {
	const originalTitle = "Note B";
	const pulledTitle = `Pulled Note B ${Date.now()}`;
	const pulledBody = `Pulled change ${Date.now()}`;
	const notePath = path.join(tempVaultDir, "note", "note-b.md");

	await openNote(page, originalTitle);
	await expect(page.locator(".bn-editor h1").first()).toHaveText(
		originalTitle,
		{ timeout: 5_000 },
	);
	await placeCaretAtEndOfBlock(page, 1);
	await expectEditorFocused(page);

	await writeVaultNote(
		page,
		notePath,
		`---
Is A: Note
Status: Active
---

# ${pulledTitle}

${pulledBody}
`,
	);
	await stubUpdatedPull(page, notePath);

	await pullFromRemote(page);

	await expect(page.getByText("Pulled 1 update(s) from remote")).toBeVisible({
		timeout: 5_000,
	});
	await expect(page.locator(".bn-editor h1").first()).toHaveText(
		pulledTitle,
		{ timeout: 5_000 },
	);
	await expect(page.locator(".bn-editor")).toContainText(pulledBody, {
		timeout: 5_000,
	});

	const noteList = page.getByTestId("note-list-container");
	await expect(noteList.getByText(pulledTitle, { exact: true })).toBeVisible({
		timeout: 5_000,
	});
	await expect(
		noteList.getByText(originalTitle, { exact: true }),
	).toHaveCount(0);
}

async function unrelatedPullKeepsEditorMounted({ page }: PlaywrightTestArgs): Promise<void> {
	const marker = `typing before unrelated pull ${Date.now()}`;
	const noteBPath = path.join(tempVaultDir, "note", "note-b.md");
	const noteCPath = path.join(tempVaultDir, "note", "note-c.md");

	await openNote(page, "Note B");
	await expect(page.locator(".bn-editor h1").first()).toHaveText("Note B", {
		timeout: 5_000,
	});
	await placeCaretAtEndOfBlock(page, 1);
	await page.keyboard.type(` ${marker}`, { delay: 20 });
	await expect(async () => {
		expect(await readVaultNote(page, noteBPath)).toContain(marker);
	}).toPass({ timeout: 10_000 });

	await installEditorSwapProbe(page);
	await expectEditorFocused(page);

	await writeVaultNote(
		page,
		noteCPath,
		`${await readVaultNote(page, noteCPath)}\n\nUnrelated pulled change ${Date.now()}\n`,
	);
	await stubUpdatedPull(page, noteCPath);

	await triggerPullCommand(page);

	await expect(page.getByText("Pulled 1 update(s) from remote")).toBeVisible({
		timeout: 5_000,
	});
	await page.waitForTimeout(500);
	expect(await readEditorSwapCount(page)).toBe(0);
	await expect
		.poll(() => activeSelectionBlockType(page), { timeout: 5_000 })
		.toBe("paragraph");
	await expectEditorFocused(page);
}

async function frontmatterOnlyPullPreservesCaretAndScroll({ page }: PlaywrightTestArgs): Promise<void> {
	const finalParagraph = `Pull refresh paragraph ${FRONTMATTER_ONLY_PARAGRAPH_COUNT}.`;
	const notePath = path.join(tempVaultDir, "note", "note-b.md");
	const noteContent = FRONTMATTER_ONLY_NOTE_CONTENT;
	await openNote(page, "Note B");
	await expect(page.locator(".bn-editor h1").first()).toHaveText("Note B", {
		timeout: 5_000,
	});
	const finalBlock = page
		.locator(".bn-block-content")
		.filter({ hasText: finalParagraph })
		.last();
	await finalBlock.scrollIntoViewIfNeeded();
	await placeCaretAtEndOfBlock(page, FRONTMATTER_ONLY_PARAGRAPH_COUNT);
	await expectEditorFocused(page);
	const scrollTopBeforePull = await readEditorScrollTop(page);
	expect(scrollTopBeforePull).toBeGreaterThan(0);
	await expect
		.poll(() => activeSelectionText(page))
		.toContain(finalParagraph);
	await installEditorSwapProbe(page);

	await writeVaultNote(
		page,
		notePath,
		noteContent.replace("Status: Active", "Status: Reviewed"),
	);
	await stubUpdatedPull(page, notePath);
	await triggerPullCommand(page);

	await expect(page.getByText("Pulled 1 update(s) from remote")).toBeVisible({
		timeout: 5_000,
	});
	await page.waitForTimeout(500);
	expect(await readEditorSwapCount(page)).toBe(0);
	await expect
		.poll(() => readEditorScrollTop(page))
		.toBe(scrollTopBeforePull);
	await expect
		.poll(() => activeSelectionText(page))
		.toContain(finalParagraph);
	await expectEditorFocused(page);
}

test.describe("Pull refreshes the open note immediately", () => {
	test.beforeEach(openPullRefreshFixtureVault);

	test.afterEach(() => {
		removeFixtureVaultCopy(tempVaultDir);
	});

	test("successful pull refreshes the open editor and note list title immediately", successfulPullRefreshesOpenEditor);

	test("@smoke unrelated pull keeps the active editor mounted with selection in place", unrelatedPullKeepsEditorMounted);

	test("@smoke frontmatter-only pull preserves the active caret and scroll position", frontmatterOnlyPullPreservesCaretAndScroll);
});
