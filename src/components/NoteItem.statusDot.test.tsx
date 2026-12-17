import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppPreferencesProvider } from "../hooks/useAppPreferences";
import type { AppLocale } from "../lib/i18n";
import { translate } from "../lib/i18n";
import { makeEntry } from "../test-utils/noteListTestUtils";
import { NoteItem } from "./NoteItem";

const STATUS_DOTS = [
	{
		noteStatus: "pendingSave",
		testId: "pending-save-indicator",
		key: "noteList.statusDot.saving",
		english: "Saving to disk…",
	},
	{
		noteStatus: "unsaved",
		testId: "unsaved-indicator",
		key: "noteList.statusDot.saving",
		english: "Saving to disk…",
	},
	{
		noteStatus: "new",
		testId: "new-indicator",
		key: "noteList.statusDot.new",
		english: "New (uncommitted)",
	},
	{
		noteStatus: "modified",
		testId: "modified-indicator",
		key: "noteList.statusDot.modified",
		english: "Modified (uncommitted)",
	},
] as const;

type StatusDotCase = (typeof STATUS_DOTS)[number];

function renderStatusDot(
	noteStatus: StatusDotCase["noteStatus"],
	appLocale: AppLocale,
) {
	render(
		<AppPreferencesProvider appLocale={appLocale}>
			<NoteItem
				entry={makeEntry({ title: "Draft" })}
				noteStatus={noteStatus}
				isSelected={false}
				typeEntryMap={{}}
				onClickNote={vi.fn()}
			/>
		</AppPreferencesProvider>,
	);
}

describe("NoteItem status dot tooltips", () => {
	it.each(STATUS_DOTS)(
		"keeps the English $noteStatus tooltip text",
		({ noteStatus, testId, english }) => {
			renderStatusDot(noteStatus, "en");

			expect(screen.getByTestId(testId)).toHaveAttribute("title", english);
		},
	);

	it.each(STATUS_DOTS)(
		"shows the $noteStatus tooltip in the app language",
		({ noteStatus, testId, key, english }) => {
			renderStatusDot(noteStatus, "it-IT");

			const title = screen.getByTestId(testId).getAttribute("title");
			expect(title).toBe(translate("it-IT", key));
			expect(title).not.toBe(english);
		},
	);
});
