import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onPhone } from "../../hooks/phoneNoteStackStore.testUtils";
import { stubFront } from "../../lib/account/account.testUtils";
import { reportSharedNotesLoad } from "../../lib/sharing/sharedNotesLoad";
import type { SharedNotesReader } from "../../lib/sharing/sharedNotesReader";
import { PhoneNoteBackBar } from "../phone/PhoneNoteBackBar";
import { SharedNoteGone } from "./SharedNoteGone";
import {
	answerSharedNotes,
	leaveSharedNotes,
	openAsGuest,
	openAsVisitor,
} from "./sharedNotes.testUtils";

function renderGone(reader: SharedNotesReader): HTMLElement {
	render(
		<>
			<PhoneNoteBackBar notePath={null} locale="en" />
			<SharedNoteGone reader={reader} locale="en" />
		</>,
	);
	return screen.getByTestId("shared-note-gone");
}

beforeEach(() => {
	answerSharedNotes();
});

afterEach(leaveSharedNotes);

describe("a shared note that is gone (TOL-637)", () => {
	it("tells a guest that it is gone and whose it was, with the way back to the others", async () => {
		openAsGuest();
		const page = renderGone("guest");

		expect(page).toHaveTextContent("This note isn’t here anymore");
		expect(
			await screen.findByText(
				"Nora Lindqvist moved it, deleted it or stopped sharing it.",
			),
		).toBeInTheDocument();
		expect(screen.getByTestId("shared-by")).toHaveTextContent(
			"Shared by Nora Lindqvist",
		);
		expect(screen.getByTestId("open-shared-list")).toBeInTheDocument();
		expect(screen.queryByTestId("shared-role-badge")).toBeNull();
		expect(screen.getAllByRole("button")).toHaveLength(1);
	});

	it("tells a link's visitor the same, with the ways on that every link has", async () => {
		openAsVisitor();
		renderGone("visitor");

		expect(
			await screen.findByText(
				"Nora Lindqvist moved it, deleted it or stopped sharing it.",
			),
		).toBeInTheDocument();
		expect(
			screen.getAllByRole("button").map((button) => button.textContent),
		).toEqual(["Log in", "Try Tolaria"]);
	});

	it("speaks of the owner when their name isn't known", async () => {
		openAsVisitor();
		stubFront({});
		renderGone("visitor");

		expect(
			await screen.findByText(
				"Its owner moved it, deleted it or stopped sharing it.",
			),
		).toBeInTheDocument();
	});

	it("leaves the bar to the phone's own", () => {
		openAsGuest();
		onPhone("note");
		const page = renderGone("guest");

		expect(page.querySelector(".breadcrumb-bar")).toBeNull();
		expect(screen.getByTestId("phone-back-to-notes")).toBeInTheDocument();
	});

	it("says that a note couldn't be loaded, and tries again", () => {
		openAsGuest();
		const page = renderGone("guest");
		act(() => reportSharedNotesLoad("failed"));
		const reload = vi.fn();
		vi.stubGlobal("location", { ...window.location, reload });

		expect(page).toHaveTextContent("The note couldn’t be loaded.");
		expect(page).not.toHaveTextContent("anymore");
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		expect(reload).toHaveBeenCalledOnce();
	});
});
