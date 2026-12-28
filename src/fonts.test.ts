import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const BUNDLED = readFileSync("src/fonts.css", "utf8");

/** What each font face loads, for which characters and weights, however the file is formatted. */
function facesOf(css: string): string[] {
	return css
		.split("@font-face")
		.slice(1)
		.map((face) => {
			const [, file] = /files\/([\w-]+\.woff2)/u.exec(face) ?? [];
			const [, range] = /unicode-range:([^;]+);/u.exec(face) ?? [];
			const [, weight] = /font-weight:([^;]+);/u.exec(face) ?? [];
			return [file, weight, range]
				.map((part) => (part ?? "").replace(/\s+/gu, ""))
				.join(" ");
		});
}

function bundledFaces(family: string): string[] {
	return facesOf(BUNDLED).filter((face) => face.startsWith(family));
}

describe("the bundled fonts", () => {
	it.each([
		["Inter", "inter"],
		["JetBrains Mono", "jetbrains-mono"],
	])("offers every part of %s that its package has", (name, family) => {
		const css = readFileSync(
			`node_modules/@fontsource-variable/${family}/wght.css`,
			"utf8",
		);

		expect(bundledFaces(family)).toEqual(facesOf(css));
		expect(BUNDLED.split(`font-family: "${name}";`)).toHaveLength(
			facesOf(css).length + 1,
		);
	});
});
