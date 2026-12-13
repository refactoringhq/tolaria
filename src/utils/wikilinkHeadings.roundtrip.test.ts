import { BlockNoteEditor } from "@blocknote/core";
import { describe, expect, it } from "vitest";
import { schema } from "../components/editorSchema";
import { blocksToMarkdownDirect } from "./blockNoteDirectMarkdown";
import {
	injectRichEditorMarkdownBlocks,
	preProcessRichEditorMarkdown,
} from "./richEditorMarkdown";

async function richEditorBlocks(markdown: string) {
	const editor = BlockNoteEditor.create({ schema });
	const parsed = await editor.tryParseMarkdownToBlocks(
		preProcessRichEditorMarkdown(markdown),
	);
	return injectRichEditorMarkdownBlocks(parsed);
}

describe("heading links in the rich editor", () => {
	const markdown =
		"# Index\n\nSee [[Project Plan#Next steps]], [[docs/plan#Setup|the setup]] and [[#Intro]].\n";

	it("keeps the Obsidian heading link form through a save", async () => {
		const blocks = await richEditorBlocks(markdown);

		expect(blocksToMarkdownDirect(blocks).markdown).toBe(markdown.trimEnd());
	});

	it("parses each heading link into one wikilink with the full target", async () => {
		const blocks = await richEditorBlocks(markdown);
		const targets = (
			(blocks[1]?.content ?? []) as {
				type: string;
				props?: { target?: string };
			}[]
		)
			.filter((item) => item.type === "wikilink")
			.map((item) => item.props?.target);

		expect(targets).toEqual([
			"Project Plan#Next steps",
			"docs/plan#Setup|the setup",
			"#Intro",
		]);
	});
});
