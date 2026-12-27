import { describe, expect, it } from "vitest";
import { getScenarioByKey } from "../scenarios/registry.ts";
import type { CatalogScreenEntry } from "../scenarios/schema.ts";
import {
	buildAgentReference,
	buildPermanentUrl,
	parseRouteSearch,
	serializeRouteSearch,
} from "../src/state/catalogRoute.ts";
import {
	type CatalogWorkerEnv,
	handleCatalogWorkerRequest,
} from "../worker/src/index.ts";

describe("catalog URL routing and permanent links", () => {
	it("round-trips platform, view, flow, screen, viewport, theme, version, and compare mode", () => {
		const parsed = parseRouteSearch(
			"?platform=web&view=changes&flow=web-invitations&screen=invite.email&viewport=phone&theme=dark&version=proposed&compare=slider&q=invite&source=web-email",
		);
		expect(parsed).toEqual({
			platform: "web",
			view: "changes",
			flowId: "web-invitations",
			screenKey: "invite.email",
			viewport: "phone",
			theme: "dark",
			version: "proposed",
			compare: "slider",
			search: "invite",
			sourceFilter: "web-email",
		});

		const serialized = serializeRouteSearch(parsed);
		expect(parseRouteSearch(serialized)).toEqual(parsed);
	});

	it("builds clean permanent URLs and Markdown references for Linear and agents", () => {
		const scenario = getScenarioByKey("invite.email");
		expect(scenario).toBeDefined();
		if (!scenario) return;

		const entry: CatalogScreenEntry = {
			scenario,
			availability: "captured",
			current: {},
			previous: {},
			proposals: [],
			diffs: {},
			hasChanges: false,
			maxDiffRatio: 0,
			changeStatus: "unchanged",
		};
		const route = parseRouteSearch(
			"?platform=web&view=flows&flow=web-invitations&screen=invite.email&viewport=desktop&theme=dark",
		);
		const url = buildPermanentUrl(route, "https://ui.tolaria.md/");
		expect(url).toContain("https://ui.tolaria.md/?platform=web");
		expect(url).toContain("screen=invite.email");
		expect(url).toContain("theme=dark");

		const ref = buildAgentReference(entry, route, "https://ui.tolaria.md/");
		expect(ref).toBe(`[invite.email · Tolaria Web · desktop · dark](${url})`);
	});
});

describe("Cloudflare Worker private catalog handler", () => {
	function makeEnv(
		objects: Map<string, string>,
		requireAccess = "true",
	): CatalogWorkerEnv {
		return {
			REQUIRE_ACCESS: requireAccess,
			CATALOG_PREFIX: "latest",
			ASSETS: {
				fetch: async () =>
					new Response("<html>catalog</html>", { status: 200 }),
			},
			CATALOG_BUCKET: {
				get: async (key) => {
					const val = objects.get(key);
					if (val === undefined) return null;
					return {
						body: new Response(val).body as ReadableStream,
						httpEtag: '"etag-1"',
					};
				},
			},
		};
	}

	it("blocks unauthenticated requests when REQUIRE_ACCESS is enabled", async () => {
		const res = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/"),
			makeEnv(new Map()),
		);
		expect(res.status).toBe(401);
		expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
	});

	it("serves R2 catalog data, capabilities, and SPA assets with security headers when authenticated", async () => {
		const env = makeEnv(
			new Map([["latest/catalog.json", '{"schemaVersion":1}']]),
		);
		const authHeaders = {
			"CF-Access-Authenticated-User-Email": "luca@example.com",
			"CF-Access-Jwt-Assertion": "signed.jwt.token",
		};

		const dataRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/catalog-data/catalog.json", {
				headers: authHeaders,
			}),
			env,
		);
		expect(dataRes.status).toBe(200);
		expect(dataRes.headers.get("Cache-Control")).toBe("no-store");
		expect(await dataRes.text()).toContain("schemaVersion");

		const capRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/api/catalog/capabilities", {
				headers: authHeaders,
			}),
			env,
		);
		expect(await capRes.json()).toEqual({
			writable: false,
			mode: "cloudflare-r2",
		});

		const traversalRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/catalog-data/..%2Fsecret", {
				headers: authHeaders,
			}),
			env,
		);
		expect([400, 404]).toContain(traversalRes.status);
	});
});
