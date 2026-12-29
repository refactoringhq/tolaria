import { crc32, deflateSync } from "node:zlib";
import type { Page } from "@playwright/test";

/** Pictures for the notes of a test, and how people put one into a note. */

export interface PictureFile {
	/** Its name below `attachments/`. */
	name: string;
	type: string;
	data: Buffer;
}

const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");

function numbers(...values: number[]): Buffer {
	const bytes = Buffer.alloc(values.length * 4);
	for (const [index, value] of values.entries())
		bytes.writeUInt32BE(value, index * 4);
	return bytes;
}

function pngPart(name: string, content: Buffer): Buffer {
	const named = Buffer.concat([Buffer.from(name), content]);
	return Buffer.concat([numbers(content.length), named, numbers(crc32(named))]);
}

/** A screenshot: one color, 480 by 200, given as red, green and blue. */
export function screenshot(name: string, color: number[]): PictureFile {
	const [width, height] = [480, 200];
	// Eight bits for each of the three colors, and nothing special.
	const header = Buffer.concat([
		numbers(width, height),
		Buffer.from([8, 2, 0, 0, 0]),
	]);
	const line = Buffer.concat([
		Buffer.alloc(1),
		Buffer.alloc(width * 3, Buffer.from(color)),
	]);
	const data = Buffer.concat([
		PNG_SIGNATURE,
		pngPart("IHDR", header),
		pngPart("IDAT", deflateSync(Buffer.alloc(line.length * height, line))),
		pngPart("IEND", Buffer.alloc(0)),
	]);
	return { name, type: "image/png", data };
}

/** A drawing: the way through the hills. */
export function drawing(name: string): PictureFile {
	const svg = [
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 200" width="480" height="200">',
		'<rect width="480" height="200" fill="#dcebdd"/>',
		'<path d="M40 160C140 20 250 190 440 40" fill="none" stroke="#2f6f4f" stroke-width="8"/>',
		"</svg>",
	];
	return { name, type: "image/svg+xml", data: Buffer.from(svg.join("")) };
}

interface Carried {
	/** What an editor of text gets from the clipboard. */
	text?: string;
	file?: PictureFile;
}

/**
 * Pastes or drops something the way the browser hands it over. Real clipboards need a permission
 * that WebKit doesn't have.
 */
export async function bring(
	page: Page,
	how: "drop" | "paste",
	{ text, file }: Carried,
): Promise<void> {
	const carried = {
		how,
		text,
		file: file && { ...file, data: file.data.toString("base64") },
	};
	await page.evaluate(({ how, text, file }) => {
		const data = new DataTransfer();
		if (text) data.setData("text/plain", text);
		if (file) {
			const bytes = Uint8Array.from(atob(file.data), (char) =>
				char.charCodeAt(0),
			);
			data.items.add(new File([bytes], file.name, { type: file.type }));
		}
		const event = new Event(how, { bubbles: true, cancelable: true });
		const field = how === "drop" ? "dataTransfer" : "clipboardData";
		Object.defineProperty(event, field, { value: data });
		document.activeElement?.dispatchEvent(event);
	}, carried);
}
