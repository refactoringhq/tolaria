import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	contrastRatio,
	resolveToken,
	type ThemeName,
	themeTokens,
} from "../lib/colorSystem/contrast";
import themeConfig from "../theme.json";

// Vitest stubs CSS imports, so the theme files are read from disk (paths relative to the repo root).
const indexCss = readFileSync("src/index.css", "utf8");
const sources = [readFileSync("src/styles/palette.css", "utf8"), indexCss];

// Editor lines must read as grey lines, not vanish into the page: the `---`
// divider (TOL-528) and the table grid.
const MIN_LINE_CONTRAST = 1.35;
const EDITOR_LINES = {
	divider: themeConfig.horizontalRule.color,
	"table border": themeConfig.table.borderColor,
};
const VAR_REFERENCE = /^var\((--[\w-]+)\)$/u;
const DARK_WORKSPACE_EDITOR_SURFACE =
	/:where\(:root\.dark\) \.app \{\s*--surface-editor: var\((--[\w-]+)\);/u;

function tokenName(value: string): string {
	const name = VAR_REFERENCE.exec(value)?.[1];
	if (!name) throw new Error(`Expected a var() reference, got ${value}`);
	return name;
}

function editorSurfaces(theme: ThemeName): string[] {
	if (theme === "light") return ["--surface-editor"];
	const workspaceSurface = DARK_WORKSPACE_EDITOR_SURFACE.exec(indexCss)?.[1];
	if (!workspaceSurface)
		throw new Error("Dark workspace editor surface not found in src/index.css");
	return ["--surface-editor", workspaceSurface];
}

function lineContrasts(lineColor: string, theme: ThemeName): number[] {
	const tokens = themeTokens(sources, theme);
	const line = resolveToken(tokens, tokenName(lineColor));
	return editorSurfaces(theme).map((surface) => {
		const background = resolveToken(tokens, surface);
		if (!line || !background)
			throw new Error(`Unresolved line ${line} on ${surface}`);
		return contrastRatio(line, background);
	});
}

describe("editor line colors", () => {
	describe.each(Object.entries(EDITOR_LINES))("%s", (_name, lineColor) => {
		it.each(["light", "dark"] as const)(
			"stays visible on every %s editor surface",
			(theme) => {
				expect(
					Math.min(...lineContrasts(lineColor, theme)),
				).toBeGreaterThanOrEqual(MIN_LINE_CONTRAST);
			},
		);
	});
});
