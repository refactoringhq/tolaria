import * as Y from "yjs";
import { DOC_BLOCKS_FRAGMENT } from "../../../packages/protocol/src/index.ts";
import { codec } from "./collabHelpers.ts";

function groupOf(doc: Y.Doc): Y.XmlElement {
	return doc.getXmlFragment(DOC_BLOCKS_FRAGMENT).get(0) as Y.XmlElement;
}

/** The block the editor makes for a line of Markdown. */
async function blockFor(markdown: string): Promise<Y.XmlElement> {
	const made = new Y.Doc();
	await codec.write(made, { markdown, revision: "" }, null);
	return (groupOf(made).get(0) as Y.XmlElement).clone();
}

/**
 * What somebody does with the images of a note they have open, the way the editor changes the
 * document: an image is a block of its own, and moving one takes it out and puts a copy in.
 */
export class Pictures {
	private readonly doc: Y.Doc;
	private readonly steps: Y.UndoManager;

	constructor(doc: Y.Doc) {
		this.doc = doc;
		const blocks = doc.getXmlFragment(DOC_BLOCKS_FRAGMENT);
		this.steps = new Y.UndoManager(blocks, { captureTimeout: 0 });
	}

	/** Puts an image at the end of the note, by its address. */
	async insert(address: string): Promise<void> {
		this.paste(await blockFor(`![A picture](${address})\n`));
	}

	paste(block: Y.XmlElement): void {
		const group = groupOf(this.doc);
		group.insert(group.length, [block]);
	}

	/** Takes the image out. The answer is what the clipboard has then. */
	cut(address: string): Y.XmlElement {
		const block = this.imageAt(address).parent as Y.XmlElement;
		const copy = block.clone();
		const group = block.parent as Y.XmlElement;
		group.delete(group.toArray().indexOf(block), 1);
		return copy;
	}

	drag(address: string): void {
		this.doc.transact(() => this.paste(this.cut(address)));
	}

	/** Gives the block of one image the address of another. */
	readdress({ from, to }: { from: string; to: string }): void {
		this.imageAt(from).setAttribute("url", to);
	}

	/** Takes back the last thing this person did. */
	undo(): void {
		this.steps.undo();
	}

	private imageAt(address: string): Y.XmlElement {
		const images = groupOf(this.doc).querySelectorAll(
			"image",
		) as Y.XmlElement[];
		const found = images.find((image) => image.getAttribute("url") === address);
		if (!found) throw new Error(`the note has no image ${address}`);
		return found;
	}
}
