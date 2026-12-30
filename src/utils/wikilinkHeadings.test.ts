import { describe, expect, it } from "vitest";
import { imitateAppleSiliconWebKit } from "../test-utils/appleSiliconWebKit";
import {
	detectHeadingRename,
	extractMarkdownHeadings,
	findHeading,
	formatHeadingLinkTarget,
	headingLinkKey,
	headingLinkText,
	rewriteHeadingLinks,
	splitWikilinkHeading,
} from "./wikilinkHeadings";

describe("splitWikilinkHeading", () => {
	it("splits the note target from the heading", () => {
		expect(splitWikilinkHeading("Project Plan#Next steps")).toEqual({
			noteTarget: "Project Plan",
			heading: "Next steps",
		});
	});

	it("drops the display label", () => {
		expect(splitWikilinkHeading("docs/plan#Setup|the setup")).toEqual({
			noteTarget: "docs/plan",
			heading: "Setup",
		});
	});

	it("keeps a plain note target without a heading", () => {
		expect(splitWikilinkHeading("docs/plan|Plan")).toEqual({
			noteTarget: "docs/plan",
			heading: null,
		});
	});

	it("reads a same-note heading link", () => {
		expect(splitWikilinkHeading("#Setup")).toEqual({
			noteTarget: "",
			heading: "Setup",
		});
	});

	it("ignores an empty heading after #", () => {
		expect(splitWikilinkHeading("Plan#  ")).toEqual({
			noteTarget: "Plan",
			heading: null,
		});
	});
});

describe("headingLinkKey", () => {
	it("ignores case, punctuation, emoji and spacing", () => {
		expect(headingLinkKey("🚀 Next Steps!")).toBe(
			headingLinkKey("next   steps"),
		);
	});

	it("falls back to the trimmed text when nothing but symbols is left", () => {
		expect(headingLinkKey(" 🚀 ")).toBe("🚀");
	});
});

describe("headingLinkText", () => {
	it("strips inline formatting and characters a wikilink cannot carry", () => {
		expect(headingLinkText("**Bold** [[Other|link]] a#b | c")).toBe(
			"Bold link a b c",
		);
	});

	it.each([
		["🔨 Plans | v2", "🔨 Plans v2"],
		["🛠️ #1 plan", "🛠️ 1 plan"],
		["🔨 See [the docs](https://example.com)", "🔨 See the docs"],
	])(
		'does so for "%s" where WebKit misses what follows an emoji',
		(heading, linkText) => {
			imitateAppleSiliconWebKit();

			expect(headingLinkText(heading)).toBe(linkText);
		},
	);
});

describe("extractMarkdownHeadings", () => {
	it("lists headings of every level and skips frontmatter and code fences", () => {
		const markdown = [
			"---",
			"title: Plan",
			"# not a heading",
			"---",
			"# Plan",
			"## *Setup* 🚀",
			"```",
			"## Inside code",
			"```",
			"###### Deep ##",
			"#NoSpace",
		].join("\n");

		expect(extractMarkdownHeadings(markdown)).toEqual([
			"Plan",
			"Setup 🚀",
			"Deep",
		]);
	});

	it("keeps hashes glued to the heading text and ignores non-headings", () => {
		const markdown = [
			"## Issue 42#",
			"## Release ### ",
			"#NoSpace",
			"####### Seven",
			"    # Indented code",
		].join("\n");

		expect(extractMarkdownHeadings(markdown)).toEqual(["Issue 42", "Release"]);
	});
});

describe("findHeading", () => {
	it("returns the first heading with a matching key", () => {
		expect(findHeading(["Intro", "Setup", "setup!"], "SETUP")).toBe("Setup");
	});

	it("returns undefined for a missing heading", () => {
		expect(findHeading(["Intro"], "Setup")).toBeUndefined();
	});
});

describe("formatHeadingLinkTarget", () => {
	it("joins the note target and the heading", () => {
		expect(formatHeadingLinkTarget("docs/plan", "Setup")).toBe(
			"docs/plan#Setup",
		);
	});
});

describe("detectHeadingRename", () => {
	it("finds one heading whose text changed in place", () => {
		expect(
			detectHeadingRename(
				["Plan", "Setup", "Notes"],
				["Plan", "Installation", "Notes"],
			),
		).toEqual({ from: "Setup", to: "Installation" });
	});

	it("ignores added or removed headings", () => {
		expect(
			detectHeadingRename(["Plan", "Setup"], ["Plan", "Setup", "Notes"]),
		).toBeNull();
	});

	it("ignores more than one change", () => {
		expect(detectHeadingRename(["A", "B"], ["C", "D"])).toBeNull();
	});

	it("ignores reformatting that keeps the same key", () => {
		expect(detectHeadingRename(["Setup"], ["Setup!"])).toBeNull();
	});

	it("ignores a heading that becomes a duplicate of another heading", () => {
		expect(
			detectHeadingRename(["Setup", "Notes"], ["Notes", "Notes"]),
		).toBeNull();
	});
});

describe("rewriteHeadingLinks", () => {
	const isTargetNote = (noteTarget: string) =>
		noteTarget === "Plan" || noteTarget === "docs/plan";

	it("rewrites links to the renamed heading and keeps labels", () => {
		const content =
			"See [[Plan#Setup]], [[docs/plan#setup|the setup]] and [[Plan#Notes]].";

		expect(
			rewriteHeadingLinks({
				content,
				from: "Setup",
				to: "Installation",
				isTargetNote,
			}),
		).toBe(
			"See [[Plan#Installation]], [[docs/plan#Installation|the setup]] and [[Plan#Notes]].",
		);
	});

	it("leaves links to other notes and code blocks alone", () => {
		const content = [
			"[[Other#Setup]] [[Plan|see #Setup]]",
			"```",
			"[[Plan#Setup]]",
			"```",
		].join("\n");

		expect(
			rewriteHeadingLinks({
				content,
				from: "Setup",
				to: "Installation",
				isTargetNote,
			}),
		).toBe(content);
	});
});
