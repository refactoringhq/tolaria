import { BlockNoteEditor } from "@blocknote/core";
import {
	act,
	cleanup,
	fireEvent,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadLocaleCatalog, translate } from "../lib/i18n";
import { schema } from "./editorSchema";

// TOL-659: a picture that can't be shown has a calm panel in its place, not a broken image.

const UNAVAILABLE = "This image can’t be shown.";

interface ImageProps {
	name?: string;
	caption?: string;
	showPreview?: boolean;
	url?: string;
}

let editor: { unmount: () => void } | null = null;

/** A note with one picture, as the editor shows it. */
function openNote(props: ImageProps) {
	const place = document.body.appendChild(document.createElement("div"));
	const created = BlockNoteEditor.create({
		schema,
		initialContent: [
			{ type: "image", props: { url: "attachments/logo.png", ...props } },
		],
		resolveFileUrl: async (url) => `blob:${url}`,
	});
	created.mount(place);
	editor = created;
	const picture = place.querySelector<HTMLImageElement>("img.bn-visual-media");
	return { editor: created, picture, place };
}

/** The browser asks for the picture and gets nothing it can show. */
async function fail(picture: HTMLImageElement | null): Promise<void> {
	if (!picture) throw new Error("There is no picture");
	await waitFor(() => expect(picture).toHaveAttribute("src"));
	await act(async () => void fireEvent.error(picture));
}

beforeEach(() => {
	document.documentElement.lang = "en";
});

afterEach(async () => {
	await act(async () => editor?.unmount());
	editor = null;
	cleanup();
	document.body.replaceChildren();
});

describe("a picture in a note", () => {
	it("is shown as it is while it loads and when it has", async () => {
		const { picture } = openNote({ name: "Logo" });

		await waitFor(() => expect(picture?.src).toBe("blob:attachments/logo.png"));
		if (picture) fireEvent.load(picture);

		expect(picture).toBeVisible();
		expect(screen.queryByText(UNAVAILABLE)).toBeNull();
	});

	it("gives way to a panel with its description when it can't be shown", async () => {
		const { picture } = openNote({ name: "Logo of the trip" });

		await fail(picture);

		expect(screen.getByText(UNAVAILABLE)).toBeVisible();
		expect(screen.getByText("Logo of the trip")).toBeVisible();
		expect(picture).not.toBeVisible();
		// The lightbox opens whatever has an address.
		expect(picture).not.toHaveAttribute("src");
	});

	it("doesn't repeat the caption, which stands below it anyway", async () => {
		const { picture } = openNote({ caption: "Our logo" });

		await fail(picture);

		expect(screen.getByText(UNAVAILABLE)).toBeVisible();
		expect(screen.getAllByText("Our logo")).toHaveLength(1);
		expect(screen.queryByText("BlockNote image")).toBeNull();
	});

	it("gets another chance when the note changes", async () => {
		const { editor: note, picture, place } = openNote({ name: "Logo" });
		await fail(picture);

		const [block] = note.document;
		await act(async () => {
			note.updateBlock(block, { props: { url: "attachments/new.png" } });
		});

		expect(screen.queryByText(UNAVAILABLE)).toBeNull();
		const shown = place.querySelector("img.bn-visual-media");
		await waitFor(() =>
			expect(shown).toHaveAttribute("src", "blob:attachments/new.png"),
		);
		expect(shown).toBeVisible();
	});

	it("keeps its address in the note", async () => {
		const { editor: note, picture } = openNote({ name: "Logo" });

		await fail(picture);

		expect(note.document[0]).toMatchObject({
			type: "image",
			props: { name: "Logo", url: "attachments/logo.png" },
		});
	});

	it.each<[string, ImageProps]>([
		["has no address yet", { url: "" }],
		["is shown by its name", { name: "Logo", showPreview: false }],
	])("is BlockNote's own when it %s", (_state, props) => {
		const { picture, place } = openNote(props);

		expect(picture).toBeNull();
		expect(place.querySelector("[data-content-type=image]")).not.toBeNull();
	});
});

describe("the text of the panel", () => {
	it("is in the language of the app, also when that changes", async () => {
		await loadLocaleCatalog("de-DE");
		document.documentElement.lang = "de-DE";
		const { picture } = openNote({ name: "Logo" });

		await fail(picture);
		expect(
			screen.getByText(translate("de-DE", "editor.image.unavailable")),
		).toBeVisible();

		await act(async () => {
			document.documentElement.lang = "en";
		});
		expect(await screen.findByText(UNAVAILABLE)).toBeVisible();
	});
});
