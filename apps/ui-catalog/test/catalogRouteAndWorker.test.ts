import { afterEach, describe, expect, it } from "vitest";
import { getScenarioByKey } from "../scenarios/registry.ts";
import type { CatalogScreenEntry } from "../scenarios/schema.ts";
import {
	buildAgentReference,
	buildPermanentUrl,
	parseRouteSearch,
	serializeRouteSearch,
} from "../src/state/catalogRoute.ts";
import { clearJwksCache } from "../worker/src/accessJwt.ts";
import {
	type CatalogWorkerEnv,
	handleCatalogWorkerRequest,
} from "../worker/src/index.ts";

function toBase64Url(input: Uint8Array): string {
	let binary = "";
	for (const byte of input) binary += String.fromCharCode(byte);
	return btoa(binary)
		.replace(/\+/gu, "-")
		.replace(/\//gu, "_")
		.replace(/=+$/u, "");
}

async function createTestSigner() {
	const pair = await crypto.subtle.generateKey(
		{
			name: "RSASSA-PKCS1-v1_5",
			modulusLength: 2048,
			publicExponent: new Uint8Array([1, 0, 1]),
			hash: "SHA-256",
		},
		true,
		["sign", "verify"],
	);
	const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
	const kid = "test-kid-1";
	const signJwt = async (claims: Record<string, unknown>) => {
		const header = toBase64Url(
			new TextEncoder().encode(JSON.stringify({ alg: "RS256", kid })),
		);
		const payload = toBase64Url(
			new TextEncoder().encode(JSON.stringify(claims)),
		);
		const signingInput = `${header}.${payload}`;
		const sig = await crypto.subtle.sign(
			"RSASSA-PKCS1-v1_5",
			pair.privateKey,
			new TextEncoder().encode(signingInput),
		);
		return `${signingInput}.${toBase64Url(new Uint8Array(sig))}`;
	};
	const fetchImpl: typeof fetch = async function strictFetch(this: unknown) {
		if (this !== undefined && this !== globalThis) {
			throw new TypeError("Illegal invocation: fetch bound to wrong receiver");
		}
		return new Response(JSON.stringify({ keys: [{ ...jwk, kid }] }), {
			status: 200,
		});
	};
	return { signJwt, fetchImpl };
}

function makeWorkerEnv(
	objects: Map<string, string>,
	overrides: Partial<CatalogWorkerEnv> = {},
): CatalogWorkerEnv {
	return {
		REQUIRE_ACCESS: "true",
		ACCESS_TEAM_DOMAIN: "tolaria.cloudflareaccess.com",
		ACCESS_AUD: "aud-tag-123",
		CATALOG_PREFIX: "latest",
		ASSETS: {
			fetch: async () => new Response("<html>catalog</html>", { status: 200 }),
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
		...overrides,
	};
}

async function createAuthedWorkerFixtures() {
	const { signJwt, fetchImpl } = await createTestSigner();
	const jwt = await signJwt({
		iss: "https://tolaria.cloudflareaccess.com",
		aud: ["aud-tag-123"],
		exp: Math.floor(Date.now() / 1000) + 300,
	});
	const env = makeWorkerEnv(
		new Map([
			["latest/catalog.json", '{"schemaVersion":2}'],
			[
				"latest/cloud-docs/invite-email__light.html",
				"<!doctype html><html><body>Email</body></html>",
			],
			["latest/site/pricing.html", "<!doctype html><html>Pricing</html>"],
			["latest/site/media/drop.svg", "<svg></svg>"],
			["latest/evil.html", "<script>alert(1)</script>"],
		]),
		{ FETCH_IMPL: fetchImpl },
	);
	return { env, headers: { "CF-Access-Jwt-Assertion": jwt } };
}

describe("catalog URL routing and permanent links", () => {
	it("round-trips platform, view, flow, screen, component, viewport, theme, and inspect", () => {
		const parsed = parseRouteSearch(
			"?platform=web&view=components&flow=web-invitations&screen=invite.email&component=sharing.dialog&viewport=phone&theme=dark&q=invite&source=web-email&inspect=1",
		);
		expect(parsed).toEqual({
			platform: "web",
			view: "components",
			flowId: "web-invitations",
			screenKey: "invite.email",
			componentId: "sharing.dialog",
			viewport: "phone",
			theme: "dark",
			search: "invite",
			sourceFilter: "web-email",
			inspect: true,
		});

		expect(parseRouteSearch(serializeRouteSearch(parsed))).toEqual(parsed);
	});

	it("builds clean permanent URLs and Markdown references for Linear and agents", () => {
		const scenario = getScenarioByKey("invite.email");
		expect(scenario).toBeDefined();
		if (!scenario) return;

		const entry: CatalogScreenEntry = {
			scenario,
			availability: "live",
			mountKind: "cloud-html",
			componentStoryIds: [],
			recentChanges: [],
		};
		const route = parseRouteSearch(
			"?platform=web&view=flows&flow=web-invitations&screen=invite.email&viewport=desktop&theme=dark",
		);
		const url = buildPermanentUrl(route, "https://ui.tolaria.md/");
		expect(url).toContain("https://ui.tolaria.md/?platform=web");
		expect(url).toContain("screen=invite.email");
		expect(url).toContain("theme=dark");
		expect(buildAgentReference(entry, route, "https://ui.tolaria.md/")).toBe(
			`[invite.email · Tolaria Web · desktop · dark](${url})`,
		);
	});
});

describe("Cloudflare Worker private interactive catalog handler", () => {
	afterEach(() => {
		clearJwksCache();
	});

	it("fails closed on missing config, missing/forged JWTs, and disallowed methods", async () => {
		const unconfigured = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/"),
			makeWorkerEnv(new Map(), { ACCESS_TEAM_DOMAIN: undefined }),
		);
		expect(unconfigured.status).toBe(503);

		const unauthed = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/"),
			makeWorkerEnv(new Map()),
		);
		expect(unauthed.status).toBe(401);
		expect(unauthed.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

		const postRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/", { method: "POST" }),
			makeWorkerEnv(new Map()),
		);
		expect(postRes.status).toBe(405);

		const { fetchImpl } = await createTestSigner();
		const forgedRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/", {
				headers: { "CF-Access-Jwt-Assertion": "eyJhbGciOiJSUzI1NiJ9.e30.!!!" },
			}),
			makeWorkerEnv(new Map(), { FETCH_IMPL: fetchImpl }),
		);
		expect(forgedRes.status).toBe(401);
		expect(forgedRes.headers.get("X-Frame-Options")).toBe("DENY");
	});

	it("serves shell, sandbox.html, script-free cloud-docs HTML, and site assets with strict CSP", async () => {
		const { env, headers } = await createAuthedWorkerFixtures();

		const shellRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/", { headers }),
			env,
		);
		expect(shellRes.status).toBe(200);
		expect(shellRes.headers.get("X-Frame-Options")).toBe("DENY");
		expect(shellRes.headers.get("Content-Security-Policy")).toContain(
			"frame-src 'self'",
		);

		const sandboxRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/sandbox.html?scenario=vault.menu", {
				headers,
			}),
			env,
		);
		expect(sandboxRes.status).toBe(200);
		expect(sandboxRes.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
		expect(sandboxRes.headers.get("Content-Security-Policy")).toContain(
			"frame-ancestors 'self'",
		);

		const cloudRes = await handleCatalogWorkerRequest(
			new Request(
				"https://ui.tolaria.md/catalog-data/cloud-docs/invite-email__light.html",
				{ headers },
			),
			env,
		);
		expect(cloudRes.status).toBe(200);
		expect(cloudRes.headers.get("Content-Security-Policy")).toContain(
			"default-src 'none'",
		);

		const siteRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/catalog-data/site/pricing.html", {
				headers,
			}),
			env,
		);
		expect(siteRes.status).toBe(200);
		expect(siteRes.headers.get("Content-Security-Policy")).not.toContain(
			"script-src 'self' 'unsafe-inline'",
		);

		const svgRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/catalog-data/site/media/drop.svg", {
				headers,
			}),
			env,
		);
		expect(svgRes.status).toBe(200);
		expect(svgRes.headers.get("Content-Security-Policy")).toContain(
			"default-src 'none'",
		);
	});

	it("normalizes encoded/duplicate slashes and blocks traversal and disallowed HTML paths", async () => {
		const { env, headers } = await createAuthedWorkerFixtures();

		const encodedRes = await handleCatalogWorkerRequest(
			new Request(
				"https://ui.tolaria.md/%63atalog-data/cloud-docs/invite-email__light.html",
				{ headers },
			),
			env,
		);
		expect(encodedRes.status).toBe(200);
		expect(encodedRes.headers.get("Content-Security-Policy")).toContain(
			"default-src 'none'",
		);

		const doubleSlashRes = await handleCatalogWorkerRequest(
			new Request(
				"https://ui.tolaria.md//catalog-data/cloud-docs/invite-email__light.html",
				{ headers },
			),
			env,
		);
		expect(doubleSlashRes.status).toBe(200);
		expect(doubleSlashRes.headers.get("Content-Security-Policy")).toContain(
			"default-src 'none'",
		);

		const capRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/api/catalog/capabilities", {
				headers,
			}),
			env,
		);
		expect(await capRes.json()).toEqual({
			mode: "interactive-live",
			storage: "cloudflare-r2",
		});

		const traversalRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/catalog-data/..%2Fsecret.json", {
				headers,
			}),
			env,
		);
		expect(traversalRes.status).toBe(400);

		const disallowedHtmlRes = await handleCatalogWorkerRequest(
			new Request("https://ui.tolaria.md/catalog-data/evil.html", { headers }),
			env,
		);
		expect(disallowedHtmlRes.status).toBe(400);
	});
});
