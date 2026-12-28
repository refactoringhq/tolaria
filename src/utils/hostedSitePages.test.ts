import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { listMarkdownFiles } from "../../scripts/build-agent-docs.mjs";
import {
	type Billed,
	HOSTED_APP,
	HOSTED_PLANS,
	planCards,
	YEARLY_DISCOUNT,
} from "../../site/hosted/plans";

// Only hands the configuration through, but brings the whole site generator along.
vi.mock("vitepress", () => ({ defineConfig: (config: unknown) => config }));

/** The website's configuration with the pages about the hosted version switched on or off. */
async function siteConfig(hostedPagesOn: boolean) {
	vi.resetModules();
	vi.doMock("../../site/hosted/switch", () => ({ hostedPagesOn }));
	const { default: config } = await import("../../site/.vitepress/config");
	const { HEADER_LINKS, FOOTER_LINKS } = await import(
		"../../site/hosted/links"
	);
	return { config, links: [...HEADER_LINKS, ...FOOTER_LINKS] };
}

describe("the pricing page", () => {
	it.each<Billed>(["yearly", "monthly"])(
		"shows what each plan costs when it is billed %s",
		(billed) => {
			const shown = planCards(billed).map(({ name, price, unit }) => [
				name,
				price,
				unit,
			]);

			expect(shown).toEqual([
				["Desktop", "Free", "macOS, Windows and Linux"],
				...HOSTED_PLANS.map(({ name, yearly, monthly }) => [
					name,
					`$${billed === "yearly" ? yearly : monthly}`,
					`per seat a month, billed ${billed}`,
				]),
			]);
		},
	);

	it("promises the discount that every plan has", () => {
		for (const { yearly, monthly } of HOSTED_PLANS) {
			expect(100 * (1 - yearly / monthly)).toBeCloseTo(YEARLY_DISCOUNT);
		}
	});

	it("has no number of its own, only those of the plans", () => {
		const component = readFileSync("site/hosted/PricingPage.vue", "utf8");
		const [template] = component.match(/<template>[\s\S]*<\/template>/u) ?? [];
		const text = template?.replace(/<[^>]*>/gu, "");

		expect(text).toContain("The desktop app is free and open source.");
		expect(text).not.toMatch(/\d/u);
	});
});

describe("the pages about the hosted version", () => {
	it("are not on the site, and nothing links to them, while they are switched off", async () => {
		const { config, links } = await siteConfig(false);

		expect(config.srcExclude).toContain("hosted/**");
		expect(links).toEqual([]);
		expect(JSON.stringify(config.themeConfig)).not.toMatch(
			/pricing|terms|hosted|lucaron/iu,
		);
	});

	it("are on the site, each with a link to it, once they are switched on", async () => {
		const { config, links } = await siteConfig(true);
		const pages = links
			.map(({ link }) => link)
			.filter((link) => !link.startsWith(HOSTED_APP));

		expect(config.srcExclude).not.toContain("hosted/**");
		expect(pages).toEqual(["/pricing", "/terms", "/hosted-privacy"]);
		for (const page of pages) {
			expect(readdirSync("site/hosted")).toContain(`${page.slice(1)}.md`);
			expect(JSON.stringify(config.themeConfig)).toContain(page);
		}
	});

	it("are linked on the landing page too, which is copied in from another repository", () => {
		const landing = readFileSync("site/landing/src/App.tsx", "utf8");

		expect(landing).toContain("...__HOSTED_HEADER__");
		expect(landing).toContain("...__HOSTED_FOOTER__");
	});

	it("never get into the docs that the desktop app brings along", async () => {
		const docs = await listMarkdownFiles("site");

		expect(docs).toContain("privacy.md");
		expect(docs.filter((doc: string) => doc.includes("hosted"))).toEqual([]);
	});
});
