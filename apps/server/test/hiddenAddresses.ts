import { imagesShown } from "../src/images/noteImages.ts";
import { noteCodec } from "../src/noteCodec.ts";
import { SALARY } from "./imageHistory.ts";

/**
 * Ways to write the salaries into a note that neither show the picture nor say anything about it,
 * until the editor or the server writes the note anew, once or more often (TOL-659). Most are what
 * the editor keeps formulas, diagrams and files in. A guest can type all of them.
 */

const PICTURE = `![a picture](${SALARY})`;

/** How the editor keeps formulas and code. */
const codePoints = (text: string): string =>
	Array.from(text, (sign) => sign.codePointAt(0)?.toString(16)).join("-");

/** How it keeps everything else, in a way in which nobody can read the values. */
function sealed(record: Readonly<Record<string, string>>): string {
	const values = Object.entries(record).map(([key, value]) => {
		const signs = Array.from(value, (sign) =>
			sign.charCodeAt(0).toString(16).padStart(4, "0"),
		);
		return `"${key}":"${signs.map((sign) => `\\u${sign}`).join("")}"`;
	});
	return encodeURIComponent(`{${values.join(",")}}`);
}

const FORMULA = codePoints(`x\n\n${PICTURE}\n\nx`);
const LONG_FORMULA = codePoints(`x\n$$\n\n${PICTURE}\n\n$$\nx`);
const CODE = codePoints(`x\`](x)\n\n${PICTURE}\n\n[\`x`);
const DIAGRAM = sealed({ source: PICTURE, diagram: "x" });
const DRAWING = sealed({
	boardId: "x",
	snapshot: "{}",
	height: `x\n\`\`\`\n\n${PICTURE}\n\n`,
	width: "1",
});
const FILE = sealed({
	name: `x](x)\n\n${PICTURE}\n\n[x`,
	url: "attachments/other.pdf",
});

export const IN_A_SENTENCE = `Words @@TOLARIA_MATH_INLINE:${FORMULA}@@ words`;

/** What it is hidden in, and how that is written. */
export const HIDDEN: readonly (readonly [string, string])[] = [
	["a formula in a sentence", IN_A_SENTENCE],
	["a formula on a line of its own", `@@TOLARIA_MATH_BLOCK:${LONG_FORMULA}@@`],
	["code in a link", `[‹LINKED_CODE:${CODE}›](x)`],
	["a diagram", `@@TOLARIA_MERMAID_BLOCK:${DIAGRAM}@@`],
	["a drawing", `@@TOLARIA_TLDRAW_BLOCK:${DRAWING}@@`],
	["a file", `@@TOLARIA_FILE_ATTACHMENT:${FILE}@@`],
	["a comment", "![a picture](attachments/sal<!-- -->ary.png)"],
	["a comment of entities", "![a](attachments/sal&lt;!-- --&gt;ary.png)"],
	["a tag", "!\\[a picture](attachments/sal<b></b>ary.png)"],
	["an empty link", "!\\[a picture](attachments/sal[]()ary.png)"],
];

/** No form takes longer than this to become a picture. */
const MAX_TIMES = 5;

/** A note each time it is written anew, up to when it shows the salaries. */
export async function writtenAnew(note: string): Promise<string[]> {
	const forms: string[] = [];
	let current = note;
	while (!(await imagesShown(current)).has(SALARY)) {
		if (forms.length > MAX_TIMES) throw new Error(`Never shown: ${note}`);
		current = await noteCodec().canonical(current);
		forms.push(current);
	}
	return forms;
}
