import { isValidElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { trackEvent } from "../lib/telemetry";
import {
	OBSIDIAN_CALLOUT_DEFINITIONS,
	type ObsidianCalloutType,
} from "../utils/calloutCatalog";
import { CALLOUT_BLOCK_TYPE } from "../utils/calloutMarkdown";
import { calloutIconForType } from "./calloutIcons";
import { createCalloutSlashMenuItem } from "./calloutSlashMenuItem";

vi.mock("../lib/telemetry", () => ({ trackEvent: vi.fn() }));

type SlashMenuEditor = Parameters<typeof createCalloutSlashMenuItem>[0];

const ALL_TYPES = OBSIDIAN_CALLOUT_DEFINITIONS.map(({ type }) => type);

function createEditorFixture() {
	const block = { id: "active-block" };
	const replaceBlocks = vi.fn(() => ({
		insertedBlocks: [{ id: "inserted-block" }],
	}));
	const setTextCursorPosition = vi.fn();
	const editor = {
		getTextCursorPosition: () => ({ block }),
		replaceBlocks,
		setTextCursorPosition,
	} as unknown as SlashMenuEditor;
	return { block, editor, replaceBlocks, setTextCursorPosition };
}

function clickSubmenuItem(editor: SlashMenuEditor, key: string) {
	createCalloutSlashMenuItem(editor)
		.submenuItems?.find((item) => item.key === key)
		?.onItemClick();
}

describe("createCalloutSlashMenuItem", () => {
	beforeEach(() => {
		vi.mocked(trackEvent).mockClear();
	});

	it("creates a callout parent command with every default style in its submenu", () => {
		const { editor } = createEditorFixture();
		const calloutTypeTitles = Object.fromEntries(
			ALL_TYPES.map((type) => [type, `title-${type}`]),
		) as Record<ObsidianCalloutType, string>;
		const calloutItem = createCalloutSlashMenuItem(editor, {
			calloutTitle: "Callout",
			calloutTypeTitles,
		});

		expect(calloutItem).toEqual(
			expect.objectContaining({
				aliases: ["admonition", "alert", "aside"],
				key: "callout",
				title: "Callout",
			}),
		);
		expect(calloutItem.submenuItems?.map((item) => item.key)).toEqual(
			ALL_TYPES.map((type) => `callout_${type}`),
		);
		expect(calloutItem.submenuItems?.map((item) => item.title)).toEqual(
			ALL_TYPES.map((type) => `title-${type}`),
		);
	});

	it("replaces the current block with the picked callout style", () => {
		const { block, editor, replaceBlocks } = createEditorFixture();
		clickSubmenuItem(editor, "callout_tip");

		expect(replaceBlocks).toHaveBeenCalledWith(
			[block],
			[{ type: CALLOUT_BLOCK_TYPE, props: { calloutType: "tip", title: "" } }],
		);
		expect(trackEvent).toHaveBeenCalledWith(
			"editor_callout_slash_command_used",
			{ type: "tip" },
		);
	});

	it("puts the cursor in the body of a callout inserted from the slash menu", () => {
		const { editor, setTextCursorPosition } = createEditorFixture();
		clickSubmenuItem(editor, "callout_note");

		expect(setTextCursorPosition).toHaveBeenCalledWith("inserted-block", "end");
	});

	it("uses a distinct Phosphor icon for every default callout type", () => {
		expect(new Set(ALL_TYPES.map(calloutIconForType)).size).toBe(
			ALL_TYPES.length,
		);
	});

	it("renders one Phosphor icon node for each callout submenu item", () => {
		const { editor } = createEditorFixture();
		const submenuItems = createCalloutSlashMenuItem(editor).submenuItems ?? [];

		for (const item of submenuItems) {
			const type = item.key.replace("callout_", "");
			expect(isValidElement(item.icon)).toBe(true);
			expect((item.icon as ReactElement).type).toBe(calloutIconForType(type));
		}
	});
});
