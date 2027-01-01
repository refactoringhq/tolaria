import type { BlockLike } from "./durableMarkdownBlocks";

/** The blocks that fenced code becomes. */
const CODE_TYPES = new Set([
	"codeBlock",
	"htmlBlock",
	"mermaidBlock",
	"tldrawBlock",
]);

function isCode(block: BlockLike | undefined): boolean {
	return CODE_TYPES.has(block?.type ?? "");
}

function withoutLastSpace(line: BlockLike): BlockLike {
	if (isCode(line) || !Array.isArray(line.content)) return line;
	const last = line.content.at(-1);
	if (!last?.text?.endsWith(" ")) return line;
	const text = last.text.slice(0, -1);
	const end = text ? [{ ...last, text }] : [];
	return { ...line, content: [...line.content.slice(0, -1), ...end] };
}

/**
 * BlockNote's parser makes a space of the line break between a line in a list item and a code
 * block right below it. A letter typed after that space would go into the block's first line.
 */
export function withoutLineBreakSpaces(blocks: BlockLike[]): BlockLike[] {
	return blocks.map((block) => {
		if (!block.children?.length) return block;
		const lines = [block, ...block.children];
		const [item, ...children] = lines.map((line, index) =>
			isCode(lines.at(index + 1)) ? withoutLastSpace(line) : line,
		);
		return { ...item, children: withoutLineBreakSpaces(children) };
	});
}
