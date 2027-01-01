import { BlockNoteEditor } from "@blocknote/core";
import { describe, expect, it } from "vitest";
import { schema } from "../components/editorSchema";
import { imitateAppleSiliconWebKit } from "../test-utils/appleSiliconWebKit";
import { serializeInlineContent } from "../utils/blockNoteDirectInline";
import {
	parseFastMarkdownInline,
	fastMarkdownTextItem as text,
} from "./editorFastMarkdownInline";

/** What a short note shows for the same text: BlockNote reads those. */
async function shortNoteContent(markdown: string): Promise<unknown> {
	const [block] = await BlockNoteEditor.create({
		schema,
	}).tryParseMarkdownToBlocks(markdown);
	return block.content;
}

/** Formatted text, and how the editor writes it. */
const WRITTEN_TEXTS = [
	{
		content: [
			text("Buy", { strike: true }),
			text(" "),
			text("milk", { bold: true, strike: true }),
			text(", eggs", { strike: true }),
		],
		markdown: "~~Buy~~ ~~**milk**~~~~, eggs~~",
	},
	{
		content: [text("Note:", { bold: true }), text("see", { italic: true })],
		markdown: "**Note:***see*",
	},
	{
		content: [text("Note", { italic: true }), text("(ok)", { bold: true })],
		markdown: "*Note***(ok)**",
	},
	{
		content: [text("Dear ❤️", { bold: true }), text("you", { italic: true })],
		markdown: "**Dear ❤️***you*",
	},
];

describe("parseFastMarkdownInline", () => {
	it.each([
		"Open my_long_file_name first",
		"Set max_retry_count to 5_000_000",
		"Ask @user_name and @other_name",
		"Keep _private and _this_ apart",
		"Call x__init__y or __init__ here",
		"_my_file_name_ and __my_other_name__",
		"A ___bold italic___ word (_quoted_), then _more_.",
		"_outer __inner__ outer_ and __outer _inner_ outer__",
		"これは日本_語_テキスト",
		"See **snake_case_name** and [snake_case](https://example.com/a_b_c)",
		"See `_a_`, `b_c_` and [_link_](https://example.com/_a/b_) or _this_",
		"Unclosed _name and __name and name_ and name__",
		"2 * 3 * 4 and a * b * c",
		"2*3**4*5 and **a*b*c**",
		"def run(*args, **kwargs)",
		"Price* and **total** and *more*",
		"***bold italic*** and ****bold****",
		"***both** italic* and foo***bar***baz",
		"*italic **both** italic* and **bold *both* bold**",
		"**bold *both*** and *italic **both***",
		"a ~~struck~~ word and ~~ loose ~~ ones",
		"a ~~~~ b ~~~~c~~ and ~~~d~~~",
	])('reads the formatting of "%s" like a short note', async (markdown) => {
		expect(parseFastMarkdownInline(markdown)).toEqual(
			await shortNoteContent(markdown),
		);
	});

	it.each(WRITTEN_TEXTS)(
		'reads "$markdown" as the content that the editor wrote',
		({ content, markdown }) => {
			expect(serializeInlineContent(content)).toBe(markdown);
			expect(parseFastMarkdownInline(markdown)).toEqual(content);
		},
	);

	it("makes no link of an address with a space where WebKit misses what follows an emoji", () => {
		imitateAppleSiliconWebKit();

		expect(parseFastMarkdownInline("[plan](🛠️ plan.pdf)")).toEqual([
			text("[plan](🛠️ plan.pdf)"),
		]);
	});
});

describe("formatting that long notes show and short notes leave out", () => {
	it.each(["🔥", "❤️", "1️⃣", "🏴󠁧󠁢󠁥󠁮󠁧󠁿"])("formats a word next to %s", (emoji) => {
		expect(parseFastMarkdownInline(`${emoji}_new_🔥`)).toEqual([
			text(emoji),
			text("new", { italic: true }),
			text("🔥"),
		]);
	});

	it.each([
		["**Note: **text", "Note: ", "text"],
		["**「注意」**です", "「注意」", "です"],
		["~~old ~~new", "old ", "new", "strike"],
	])(
		'keeps the formatting of "%s"',
		(markdown, styled, rest, style = "bold") => {
			expect(parseFastMarkdownInline(markdown)).toEqual([
				text(styled, { [style]: true }),
				text(rest),
			]);
		},
	);
});
