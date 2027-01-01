import type { BlockLike } from "./durableMarkdownBlocks";

type Markdown = string;

export interface BlockWriter {
	/** Whether `write` leaves out a block when it's in another one, such as a diagram in a list item. */
	isSpecial: (block: BlockLike) => boolean;
	/** Leaves out what is in a special block. */
	write: (blocks: BlockLike[]) => Markdown;
}

const PLACE_RE = /^(.*)@@TOLARIA-NESTED-BLOCK:(\d+)@@$/gm;

function placeOf(index: number): BlockLike {
	const text = `@@TOLARIA-NESTED-BLOCK:${index}@@`;
	return { type: "paragraph", content: [{ type: "text", text }], children: [] };
}

function children(block: BlockLike): BlockLike[] {
	return block.children ?? [];
}

/** Writes all blocks, also special ones in others and those in special ones, which go below them. */
export function writeNestedBlocks(
	blocks: BlockLike[],
	{ isSpecial, write }: BlockWriter,
): Markdown {
	const special: BlockLike[] = [];
	const addPlace = (block: BlockLike) => placeOf(special.push(block) - 1);
	const unnested = (block: BlockLike): BlockLike[] => {
		if (!isSpecial(block) || !children(block).length) return [block];
		return [{ ...block, children: [] }, ...children(block).flatMap(unnested)];
	};
	/** The same object if nothing changes: the writer knows blocks that it has written. */
	const withPlaces = (block: BlockLike): BlockLike => {
		const placed = children(block)
			.flatMap(unnested)
			.map((child) => (isSpecial(child) ? addPlace(child) : withPlaces(child)));
		const isSame = placed.every(
			(child, index) => child === children(block).at(index),
		);
		return isSame ? block : { ...block, children: placed };
	};

	const markdown = write(blocks.flatMap(unnested).map(withPlaces));
	if (!special.length) return markdown;
	return markdown.replace(PLACE_RE, (_place, above: string, place: string) => {
		const index = Number(place);
		const lines = write(special.slice(index, index + 1)).trimEnd();
		return `${above}${lines.replaceAll("\n", `\n${" ".repeat(above.length)}`)}`;
	});
}
