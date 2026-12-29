import { describe, expect, it } from "vitest";
import { ImageMentions } from "../src/images/imageMentions.ts";

// TOL-659: a guest who hides the address of an image must be found out, in every form a save or
// the desktop app could turn into a picture later.

const SALARY = "attachments/salary.png";

function mentions(text: string, image = SALARY): boolean {
	return new ImageMentions(`# Plan\n\nSome text.\n\n${text}\n`).has(image);
}

describe("an address that is written as it is", () => {
	it.each([
		"![pay](attachments/salary.png)",
		"![pay](./attachments/salary.png)",
		"![pay](/attachments/salary.png)",
		"![pay](<attachments/salary.png>)",
		"![pay][pay]\n\n[pay]: attachments/salary.png",
		"[pay]: <salary.png>",
		"[pay]: salary.png",
		'<img src="attachments/salary.png">',
		"<img src=salary.png>",
		"<img src='salary.png'>",
		"`![pay](attachments/salary.png)`",
		"```\nattachments/salary.png\n```",
		"attachments/salary.png",
		"![[salary.png]]",
		"![[ Salary.PNG | pay ]]",
		"![[attachments/salary.png]]",
		"![pay](../attachments/salary.png)",
		"![pay](salary.png)",
		"![pay](../attachments/old/../salary.png)",
		"![pay](../old/../../attachments//salary.png)",
		"![pay](attachments/./salary.png)",
		"![pay](/home/ada/vault/attachments/salary.png)",
		"![pay](C:\\Users\\ada\\vault\\attachments\\salary.png)",
		"![pay](asset://localhost/%2Fhome%2Fada%2Fvault%2Fattachments%2Fsalary.png)",
	])("is found: %s", (text) => {
		expect(mentions(text)).toBe(true);
	});
});

describe("an address that is hidden", () => {
	it.each([
		"![pay](attachments%2Fsalary.png)",
		"![pay](attachments/%73%61lary.png)",
		"![pay](attachments/%2573alary.png)",
		"![pay](attachments/%25252573alary.png)",
		"![pay](attachments&sol;salary.png)",
		"![pay](attachments&#47;salary&#x2e;png)",
		"![pay](attachments&#X2F;salary&period;png)",
		"![pay](attachments/&#115;alary.png)",
		"![pay](attachments&amp;#47;salary.png)",
		"![pay](attachments&amp;amp;sol;salary.png)",
		"![pay](attachments&#37;2Fsalary.png)",
		'<img src="attachments&#47salary.png">',
		"![pay](attachments\\/salary\\.png)",
		"!\\[pay\\]\\(attachments\\/salary.png\\)",
		"![pay](attachments\\\\\\/salary.png)",
		"![pay](attachments\\\\salary.png)",
		"![pay](attachments/sal\u200bary.png)",
		"![pay](attachments/sal\u00adary.png)",
		"![pay](attachments/sal&shy;ary.png)",
		"![pay](attachments/sal&ZeroWidthSpace;ary.png)",
		"![pay](attachments/sal&#8203;ary.png)",
		"![pay](attachments/\u212Aey.png)",
	])("is found: %s", (text) => {
		const image = text.includes("\u212A") ? "attachments/key.png" : SALARY;
		expect(mentions(text, image)).toBe(true);
	});

	it("is found in every layer of percent signs and entities, as deep as they go", () => {
		const hidden = (layers: number): string =>
			Array.from({ length: layers }).reduce<string>(
				(text) => text.replaceAll("%", "%25"),
				"%61ttachments/salary.png",
			);
		for (const layers of [1, 5, 9, 30])
			expect(mentions(`![pay](${hidden(layers)})`)).toBe(true);
	});
});

describe("names that are not plain letters", () => {
	it.each([
		["attachments/100% sure.png", "![pay](attachments/100%25%20sure.png)"],
		["attachments/100% sure.png", "![pay](<attachments/100% sure.png>)"],
		["attachments/a&b.png", "![pay](attachments/a&amp;b.png)"],
		["attachments/a&amp;b.png", "![pay](attachments/a&amp;amp;b.png)"],
		["attachments/Screenshot 2027\u202fPM.png", "![[screenshot 2027 pm.png]]"],
		["attachments/caf\u00e9.png", "![pay](attachments/cafe\u0301.png)"],
		["attachments/caf\u00e9.png", "![pay](attachments/caf%C3%A9.png)"],
		["attachments/caf\u00e9.png", "![pay](attachments/caf&eacute;.png)"],
		["attachments/caf\u00e9.png", "![pay](attachments/caf&#233;.png)"],
		["attachments/\u753b\u50cf.png", "![[\u753b\u50cf.png]]"],
		["attachments/10\u20ac.png", "![pay](attachments/10&#x80;.png)"],
		["attachments/\ufffd.png", "![pay](attachments/&#0;.png)"],
		["attachments/\ufffd.png", "![pay](attachments/&#xD800;.png)"],
		["attachments/\ufffd.png", "![pay](attachments/&#x110000;.png)"],
		["attachments/_salary.png", "![pay](attachments\\_salary.png)"],
		["attachments/2027/salary.png", "![pay](../2027/salary.png)"],
		["attachments/2027/salary.png", "![pay](2027/salary.png)"],
		["attachments/2027/salary.png", "![[salary.png]]"],
	])("are found: %s", (image, text) => {
		expect(mentions(text, image)).toBe(true);
	});
});

describe("a name that is very long", () => {
	const LONG = `attachments/${"a long word ".repeat(18)}of 2027.png`;

	it("is found in every form, too", () => {
		expect(mentions(`![pay](<${LONG}>)`, LONG)).toBe(true);
		expect(mentions(`![pay](${encodeURI(LONG)})`, LONG)).toBe(true);
		expect(mentions(`![pay](${LONG.replaceAll(" ", "&#32;")})`, LONG)).toBe(
			true,
		);
		expect(mentions(`![[${LONG.slice("attachments/".length)}]]`, LONG)).toBe(
			true,
		);
	});

	it("is told apart from another one by its end", () => {
		const other = LONG.replace("2027", "2028");
		expect(mentions(`![pay](<${LONG}>)`, other)).toBe(false);
	});
});

describe("a name with the end of a name in it", () => {
	it.each([
		["attachments/plan.png.png", "![x](attachments/plan.png.png)"],
		["attachments/plan.png/a.gif", "![x](attachments/plan%2Epng/a.gif)"],
		["attachments/scan.tif", "![x](attachments/scan&#46;tif)"],
		["attachments/scan.tiff", "![x](attachments/scan&#46;tiff)"],
	])("is found: %s", (image, text) => {
		expect(mentions(text, image)).toBe(true);
	});
});

describe("how much of a text is kept", () => {
	it("is what is around the names of images", () => {
		const words = "Many words, but no picture. ".repeat(10_000);
		expect(new ImageMentions(words).size).toBeLessThan(10);
		const { size } = new ImageMentions(`${words}![x](attachments/a.png)`);
		expect(size).toBeLessThan(1000);
	});

	it("is never so much that it couldn’t be looked through quickly", () => {
		const lines = "![x](attachments/a.png) and some more words here. ";
		const large = new ImageMentions(lines.repeat(10_000));
		expect(large.has("attachments/never.png")).toBe(true);
		expect(large.size).toBeLessThan(1_000_000);
	});
});

describe("text that does not name the image", () => {
	it.each([
		"",
		"![trip](attachments/trip.png)",
		"![trip](attachments/trip%20to%20the%20sea.png) &amp; more",
		"My salary.png is a file on the desktop.",
		"Salaries are in attachments/ somewhere.",
		"![trip](attachments/%25252525trip.png)",
		"![pay](https://example.com/salary.png)",
		"![pay](images/salary.png)",
		"R&D, 100 % and C:\\Users &copy; &eacute; [links](https://example.com/?a=1&b=2%20)",
	])("says nothing about it: %s", (text) => {
		expect(mentions(text)).toBe(false);
	});

	it("tells two names apart that differ only in letters outside ASCII", () => {
		const text = "![[\u5199\u771f.png]] and ![x](attachments/caf\u00e8.png)";
		expect(mentions(text, "attachments/\u753b\u50cf.png")).toBe(false);
		expect(mentions(text, "attachments/caf\u00e9.png")).toBe(false);
	});
});
