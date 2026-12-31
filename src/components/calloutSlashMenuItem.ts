import type { getDefaultReactSlashMenuItems } from "@blocknote/react";
import { createElement } from "react";
import { trackEvent } from "../lib/telemetry";
import {
	OBSIDIAN_CALLOUT_DEFINITIONS,
	type ObsidianCalloutType,
} from "../utils/calloutCatalog";
import { CALLOUT_BLOCK_TYPE, calloutHeading } from "../utils/calloutMarkdown";
import { calloutIconForType } from "./calloutIcons";
import type {
	TolariaSlashMenuItem,
	TolariaSlashMenuLabels,
} from "./tolariaEditorFormattingConfig";

type CalloutSlashMenuLabels = Pick<
	TolariaSlashMenuLabels,
	"calloutTitle" | "calloutTypeTitles"
>;

interface CalloutInsertEditor {
	getTextCursorPosition: () => { block: unknown };
	replaceBlocks: (
		blocksToReplace: unknown[],
		blocksToInsert: Array<Record<string, unknown>>,
	) => { insertedBlocks?: Array<{ id: string }> } | undefined;
	setTextCursorPosition?: (blockId: string, placement: "end") => void;
}

const DEFAULT_CALLOUT_SLASH_MENU_LABELS: CalloutSlashMenuLabels = {
	calloutTitle: "Callout",
	calloutTypeTitles: Object.fromEntries(
		OBSIDIAN_CALLOUT_DEFINITIONS.map(({ type }) => [
			type,
			calloutHeading(type, ""),
		]),
	) as Record<ObsidianCalloutType, string>,
};

function insertCallout(editor: CalloutInsertEditor, type: ObsidianCalloutType) {
	const block = editor.getTextCursorPosition().block;
	const result = editor.replaceBlocks(
		[block],
		[{ type: CALLOUT_BLOCK_TYPE, props: { calloutType: type, title: "" } }],
	);
	const inserted = result?.insertedBlocks?.at(0);
	if (inserted) editor.setTextCursorPosition?.(inserted.id, "end");
	trackEvent("editor_callout_slash_command_used", { type });
}

export function createCalloutSlashMenuItem(
	editor: Parameters<typeof getDefaultReactSlashMenuItems>[0],
	labels: CalloutSlashMenuLabels = DEFAULT_CALLOUT_SLASH_MENU_LABELS,
): TolariaSlashMenuItem {
	const blockEditor = editor as unknown as CalloutInsertEditor;
	const titles = new Map<string, string>(
		Object.entries(labels.calloutTypeTitles),
	);
	const submenuItems = OBSIDIAN_CALLOUT_DEFINITIONS.map(
		({ aliases, type }) =>
			({
				aliases: [...aliases],
				icon: createElement(calloutIconForType(type), {
					"aria-hidden": true,
					className: "size-[18px]",
					size: 18,
					weight: "regular",
				}),
				key: `callout_${type}`,
				onItemClick: () => insertCallout(blockEditor, type),
				title: titles.get(type) ?? type,
			}) satisfies TolariaSlashMenuItem,
	);

	return {
		aliases: ["admonition", "alert", "aside"],
		badge: "›",
		key: "callout",
		onItemClick: () => {},
		submenuItems,
		title: labels.calloutTitle,
	} as TolariaSlashMenuItem;
}
