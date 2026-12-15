import { expect } from "@playwright/test";
import {
	fixtureVaultTest as test,
	waitForCaretInTitle,
	waitForSavedHeading,
} from "../helpers/appReadiness";

test("new-note title updates settle while sidebar tooltips and the note list rerender @smoke", async ({
	vaultApp,
}) => {
	const { page, vaultPath } = vaultApp;
	// The flow waits on three of the app's own debounce timers (two saves and the untitled
	// rename, about 8 s on an idle machine) besides typing and two note switches. Every wait
	// ends on an app signal; slow() only keeps the test's hang guard above that floor once a
	// loaded runner stretches the rest (TOL-575).
	test.slow();
	const errors: string[] = [];
	const collect = (message: string) => {
		if (/Maximum update depth|#185/.test(message)) errors.push(message);
	};
	page.on("pageerror", (error) => collect(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") collect(message.text());
	});

	await page.locator('button[aria-label="Create new note"]').click();
	const editor = page.locator(".bn-editor");
	await waitForCaretInTitle(page);
	await expect(editor).toBeFocused();
	await page.keyboard.type("Update depth regression", { delay: 20 });
	await page.keyboard.press("Enter");
	await page.keyboard.type(
		"Editing remains available after creating the note.",
		{ delay: 10 },
	);

	const noteList = page.getByTestId("note-list-container");
	// Title sync, the save and the untitled-note rename all follow the typing pause. Wait
	// for the app to save the note under its new name, however long a loaded runner takes,
	// then expect the note list to have the title: the saved file is the signal, the note
	// list is the behavior checked. The rename also enables Go Back below (TOL-575).
	const savedNote = { page, vaultPath, fileName: "update-depth-regression.md" };
	await waitForSavedHeading({
		...savedNote,
		heading: "Update depth regression",
	});
	await expect(
		noteList.getByText("Update depth regression", { exact: true }),
	).toBeVisible();
	const back = page
		.locator("aside")
		.getByRole("button", { name: "Go Back", exact: true });
	await back.hover();
	await expect(page.getByRole("tooltip")).toContainText("Go Back");
	await noteList.getByText("Alpha Project", { exact: true }).click();
	await noteList.getByText("Update depth regression", { exact: true }).click();
	await expect(editor).toContainText(
		"Editing remains available after creating the note.",
	);
	await editor.getByRole("heading", { level: 1 }).click();
	await page.keyboard.press("End");
	await page.keyboard.type(" revised", { delay: 20 });
	await waitForSavedHeading({
		...savedNote,
		heading: "Update depth regression revised",
	});
	await expect(
		noteList.getByText("Update depth regression revised", { exact: true }),
	).toBeVisible();
	expect(errors).toEqual([]);
});
