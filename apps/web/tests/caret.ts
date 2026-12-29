import { expect, type Locator } from "@playwright/test";

/** Longer than the 20 ms after which ProseMirror compares the caret with its own. */
const SETTLED_MS = 40;

function holdsCaret(line: Element, settledMs: number): Promise<boolean> {
	return new Promise((answer) => {
		setTimeout(() => {
			const caret = document.getSelection()?.anchorNode ?? null;
			answer(line.contains(caret));
		}, settledMs);
	});
}

/**
 * Puts the caret behind a line of the note, as a click there and the End key do it. The click
 * that gives the editor the focus can get lost on a busy machine: when the browser reports it
 * late, ProseMirror puts the caret back to the title. Once the editor has the focus, it holds.
 */
export async function putCaretBehind(line: Locator): Promise<void> {
	await expect(async () => {
		await line.click();
		expect(await line.evaluate(holdsCaret, SETTLED_MS)).toBe(true);
	}).toPass();
	await line.page().keyboard.press("End");
}
