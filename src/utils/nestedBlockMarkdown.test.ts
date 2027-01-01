import { describe, expect, it } from "vitest";
import type { BlockLike } from "./durableMarkdownBlocks";
import { writeNestedBlocks } from "./nestedBlockMarkdown";

function block(type: string, text = "", children: BlockLike[] = []): BlockLike {
	return { type, content: [{ type: "text", text }], children };
}

const paragraph = (text: string) => block("paragraph", text);
const item = (text: string, ...children: BlockLike[]) =>
	block("item", text, children);
const diagram = (...children: BlockLike[]) =>
	block("diagram", "graph\n  A", children);

const isSpecial = ({ type }: BlockLike) => type === "diagram";

/** Writes list items with what is in them, but no diagram that is in another block and nothing that is in a diagram. */
function write(blocks: BlockLike[]): string {
	const written = blocks.map(({ type, content, children = [] }) => {
		const [{ text = "" } = {}] = Array.isArray(content) ? content : [];
		if (type === "diagram") return `(\n${text}\n)`;
		const below = children.filter((child) => !isSpecial(child));
		const lines = below.length ? `\n${write(below).trimEnd()}` : "";
		return `${type === "item" ? "- " : ""}${text}${lines.replace(/\n/g, "\n  ")}`;
	});
	return `${written.join("\n")}\n`;
}

const writeNested = (blocks: BlockLike[]) =>
	writeNestedBlocks(blocks, { isSpecial, write });

describe("writing blocks that are in other ones", () => {
	it.each<[name: string, blocks: BlockLike[], written: string]>([
		[
			"a diagram in a list item",
			[item("tea", diagram())],
			"- tea\n  (\n  graph\n    A\n  )\n",
		],
		[
			"a diagram in a nested item",
			[item("tea", item("milk", diagram()), item("oat"))],
			"- tea\n  - milk\n    (\n    graph\n      A\n    )\n  - oat\n",
		],
		[
			"two diagrams in a list item",
			[item("tea", diagram(), paragraph("or"), diagram())],
			"- tea\n  (\n  graph\n    A\n  )\n  or\n  (\n  graph\n    A\n  )\n",
		],
		[
			"what is in a diagram below it",
			[diagram(item("tea"), diagram(item("milk"))), paragraph("end")],
			"(\ngraph\n  A\n)\n- tea\n(\ngraph\n  A\n)\n- milk\nend\n",
		],
		[
			"what is in a diagram in a list item",
			[item("tea", diagram(item("milk")))],
			"- tea\n  (\n  graph\n    A\n  )\n  - milk\n",
		],
	])("writes %s", (_name, blocks, written) => {
		expect(writeNested(blocks)).toBe(written);
	});

	it("doesn't take a dollar sign in a block for a part of it", () => {
		const price = block("diagram", "$& for $1");
		expect(writeNested([item("tea", price)])).toBe(
			"- tea\n  (\n  $& for $1\n  )\n",
		);
	});

	it("gives the writer the same blocks when none of them is special", () => {
		const blocks = [item("tea", item("milk")), diagram()];
		const written: BlockLike[][] = [];
		writeNestedBlocks(blocks, {
			isSpecial,
			write: (given) => {
				written.push(given);
				return "";
			},
		});
		expect(written).toHaveLength(1);
		expect(written.flat()).toEqual(blocks);
		for (const [index, given] of written.flat().entries())
			expect(given).toBe(blocks.at(index));
	});
});
