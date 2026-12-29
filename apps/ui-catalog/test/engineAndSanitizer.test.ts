import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	matchRecentChangesForScenario,
	parseGitLogOutput,
} from "../engine/gitHistory.ts";
import { sanitizeCloudHtml } from "../engine/htmlSanitizer.ts";
import { buildCatalogManifest } from "../engine/manifestBuilder.ts";
import { writeJsonFile } from "../engine/pathSafety.ts";
import { rewriteSiteHtmlForCatalog } from "../engine/siteSync.ts";
import { getScenarioByKey } from "../scenarios/registry.ts";

describe("Cloud HTML sanitizer", () => {
	it("strips scripts, event handlers, meta refresh, and neutralizes navigation while stamping theme", () => {
		const raw = `<!doctype html>
<html lang="en">
<head>
<meta http-equiv="refresh" content="0;url=https://evil.test">
<script>alert("xss")</script>
<style>:root[data-theme="dark"]{background:#111;}</style>
</head>
<body onload="evil()">
<a href="/billing" onclick="steal()">Billing</a>
<a href="javascript:alert(1)">Bad</a>
<form action="/api/billing/portal" method="post"><button>Update card</button></form>
</body>
</html>`;
		const sanitized = sanitizeCloudHtml(raw, "dark");
		expect(sanitized).not.toContain("<script");
		expect(sanitized).not.toContain("alert(");
		expect(sanitized).not.toContain("onload=");
		expect(sanitized).not.toContain("onclick=");
		expect(sanitized).not.toContain("http-equiv=");
		expect(sanitized).toContain('data-theme="dark"');
		expect(sanitized).toContain('class="dark"');
		expect(sanitized).toContain('href="#catalog-preview"');
		expect(sanitized).toContain('data-catalog-href="/billing"');
		expect(sanitized).toContain('action="#catalog-preview"');
	});

	it("blocks parser-level sanitizer bypasses (nested tags, slash attributes, encoded meta-refresh, data links, embeds)", () => {
		const hostile = `<!doctype html>
<html><head>
<meta http-equiv="&#x72;efresh" content="0;url=https://evil.test">
<base href="https://evil.test/">
</head><body>
<scr<meta http-equiv="refresh">ipt>alert(1)</script>
<img/onerror=alert(1) src="data:text/html,<script>alert(1)</script>">
<a href="data:text/html,<script>alert(1)</script>">Evil</a>
<iframe srcdoc="<script>alert(1)</script>"></iframe>
<form action="/ok"><button formaction="https://evil.test">Go</button></form>
</body></html>`;
		const out = sanitizeCloudHtml(hostile, "light");
		expect(out).not.toContain("<script");
		expect(out).not.toContain("<meta");
		expect(out).not.toContain("<base");
		expect(out).not.toContain("<iframe");
		expect(out).not.toContain("onerror");
		expect(out).not.toContain("formaction");
		expect(out).not.toContain("data:text/html");
		expect(out).toContain('data-theme="light"');
	});

	it("rewrites built site root asset paths and strips analytics, manifest links, and inline bootstrap scripts", () => {
		const vpRaw = `<head><meta name="generator" content="VitePress v1.6.4"><link rel="stylesheet" href="/assets/index.css"><link rel="preload" href="/fonts/Inter.woff2"><script type="module" src="/assets/app.js"></script><script async src="https://www.googletagmanager.com/gtag/js?id=G-1"></script></head>`;
		const vpOut = rewriteSiteHtmlForCatalog(vpRaw);
		expect(vpOut).not.toContain("<script");
		expect(vpOut).not.toContain("googletagmanager.com");
		expect(vpOut).toContain('href="/catalog-data/site/assets/index.css"');
		expect(vpOut).toContain('href="/catalog-data/site/fonts/Inter.woff2"');

		const landingRaw = `<html lang="en"><head><script>document.documentElement.classList.add("js")</script><link rel="manifest" href="/manifest.webmanifest" /><script type="module" src="/assets/index-abc.js"></script></head></html>`;
		const landingOut = rewriteSiteHtmlForCatalog(landingRaw);
		expect(landingOut).toContain('<html lang="en" class="js">');
		expect(landingOut).not.toContain("classList.add");
		expect(landingOut).not.toContain("manifest.webmanifest");
		expect(landingOut).toContain('src="/catalog-data/site/assets/index-abc.js"');
	});
});

describe("Git history matcher and interactive manifest builder", () => {
	it("parses git log output and matches commits to scenarios via componentHints", () => {
		const raw = `\x1eaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\x1f2026-12-28T10:00:00Z\x1ffeat(web): polish account menu\nsrc/components/web-chrome/AccountMenu.tsx\nsrc/other.ts\n`;
		const commits = parseGitLogOutput(raw);
		expect(commits).toHaveLength(1);
		const scenario = getScenarioByKey("account.menu");
		expect(scenario).toBeDefined();
		if (!scenario) return;

		const matched = matchRecentChangesForScenario(scenario, commits);
		expect(matched).toHaveLength(1);
		expect(matched[0]?.shortSha).toBe("aaaaaaaa");
		expect(matched[0]?.matchedFiles).toEqual([
			"src/components/web-chrome/AccountMenu.tsx",
		]);
	});

	it("ingests cloud HTML docs and builds v2 interactive manifest with zero PNGs", async () => {
		const tempRoot = await mkdtemp(join(tmpdir(), "tolaria-live-catalog-"));
		try {
			await writeJsonFile(tempRoot, "data/cloud-docs/fragment.json", {
				schemaVersion: 2,
				runner: "web-cloud",
				generatedAt: "2026-12-28T12:00:00.000Z",
				cloudCommitSha: "c10ud999",
				docs: [
					{
						screenKey: "invite.email",
						source: "web-email",
						relativeHtmlPath: "raw/invite-email.html",
						generatedAt: "2026-12-28T12:00:00.000Z",
					},
				],
			});
			await writeJsonFile(tempRoot, "data/cloud-docs/raw/.keep.json", {});
			await writeFile(
				join(tempRoot, "data/cloud-docs/raw/invite-email.html"),
				"<!doctype html><html><head></head><body><script>bad()</script><h1>Invite</h1></body></html>",
				"utf8",
			);

			const manifest = await buildCatalogManifest({
				repoRoot: tempRoot,
				catalogRoot: tempRoot,
				tolariaSha: "abc123456789",
				commits: [],
			});

			expect(manifest.schemaVersion).toBe(2);
			expect(manifest.summary.desktop.liveScreens).toBe(
				manifest.summary.desktop.totalScreens,
			);
			const inviteEmail = manifest.screens.find(
				(s) => s.scenario.key === "invite.email",
			);
			expect(inviteEmail?.availability).toBe("live");
			expect(inviteEmail?.mountKind).toBe("cloud-html");
			expect(inviteEmail?.cloudHtml?.light).toBe(
				"catalog-data/cloud-docs/invite-email__light.html",
			);
			expect(inviteEmail?.cloudHtml?.dark).toBe(
				"catalog-data/cloud-docs/invite-email__dark.html",
			);
		} finally {
			await rm(tempRoot, { recursive: true, force: true });
		}
	});
});
