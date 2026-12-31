import { verifyCloudflareAccessJwt } from "./accessJwt.ts";

interface R2ObjectBodyLike {
	body: ReadableStream;
	httpEtag: string;
	httpMetadata?: { contentType?: string };
}

interface R2BucketLike {
	get(key: string): Promise<R2ObjectBodyLike | null>;
}

interface AssetsBindingLike {
	fetch(request: Request): Promise<Response>;
}

interface AssetPathInput {
	pathname: string;
	prefix: string;
}

type AssetSecurityMode =
	| "shell"
	| "sandbox-app"
	| "cloud-doc"
	| "site-asset"
	| "site-static";

interface ResolvedAsset {
	key: string;
	contentType: string;
	securityMode: AssetSecurityMode;
	cacheControl: string;
}

export interface CatalogWorkerEnv {
	ASSETS: AssetsBindingLike;
	CATALOG_BUCKET: R2BucketLike;
	REQUIRE_ACCESS?: string;
	ACCESS_TEAM_DOMAIN?: string;
	ACCESS_AUD?: string;
	CATALOG_PREFIX?: string;
	FETCH_IMPL?: typeof fetch;
}

const BASE_SECURITY_HEADERS: Record<string, string> = {
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "no-referrer",
	"X-Robots-Tag": "noindex, nofollow",
};

const SHELL_SECURITY_HEADERS: Record<string, string> = {
	...BASE_SECURITY_HEADERS,
	"X-Frame-Options": "DENY",
};

const EMBEDDED_SECURITY_HEADERS: Record<string, string> = {
	...BASE_SECURITY_HEADERS,
	"X-Frame-Options": "SAMEORIGIN",
};

const CSP_BY_MODE: Record<AssetSecurityMode, string> = {
	shell:
		"default-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
	"sandbox-app":
		"default-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'",
	"cloud-doc":
		"default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; form-action 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'",
	"site-asset":
		"default-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
	"site-static":
		"default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'",
};

const SITE_ALLOWED_MIME: Readonly<Record<string, string>> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".webp": "image/webp",
	".ico": "image/x-icon",
	".woff2": "font/woff2",
	".woff": "font/woff",
};

const READ_METHODS = new Set(["GET", "HEAD"]);
const CONTROL_CHAR_REGEX = /\p{Cc}/u;

function withSecurityHeaders(
	response: Response,
	mode: AssetSecurityMode = "shell",
): Response {
	const headers = new Headers(response.headers);
	const headerTable =
		mode === "shell" ? SHELL_SECURITY_HEADERS : EMBEDDED_SECURITY_HEADERS;
	for (const [key, value] of Object.entries(headerTable)) {
		headers.set(key, value);
	}
	headers.set("Content-Security-Policy", CSP_BY_MODE[mode]);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

function errorResponse(status: number, message: string): Response {
	return withSecurityHeaders(
		new Response(message, {
			status,
			headers: { "Content-Type": "text/plain; charset=utf-8" },
		}),
	);
}

function methodNotAllowedResponse(): Response {
	return withSecurityHeaders(
		new Response("Method not allowed", {
			status: 405,
			headers: { Allow: "GET, HEAD" },
		}),
	);
}

function capabilitiesResponse(): Response {
	return withSecurityHeaders(
		new Response(
			JSON.stringify({
				mode: "interactive-live",
				storage: "cloudflare-r2",
			}),
			{
				status: 200,
				headers: {
					"Content-Type": "application/json; charset=utf-8",
					"Cache-Control": "no-store",
				},
			},
		),
	);
}

function readAccessConfig(
	env: CatalogWorkerEnv,
): { teamDomain: string; audience: string } | null {
	const teamDomain = env.ACCESS_TEAM_DOMAIN?.trim();
	const audience = env.ACCESS_AUD?.trim();
	return teamDomain && audience ? { teamDomain, audience } : null;
}

async function authorizeRequest(
	request: Request,
	env: CatalogWorkerEnv,
): Promise<Response | null> {
	if (env.REQUIRE_ACCESS === "false") return null;
	const accessConfig = readAccessConfig(env);
	if (!accessConfig) {
		return errorResponse(
			503,
			"Cloudflare Access verification is not configured.",
		);
	}
	const jwt = request.headers.get("CF-Access-Jwt-Assertion")?.trim();
	if (!jwt) {
		return errorResponse(401, "Cloudflare Access authentication required.");
	}
	const valid = await verifyCloudflareAccessJwt(jwt, {
		...accessConfig,
		fetchImpl: env.FETCH_IMPL,
	});
	return valid
		? null
		: errorResponse(401, "Invalid Cloudflare Access assertion.");
}

function hasUnsafePathChars(text: string): boolean {
	return text.includes("\\") || CONTROL_CHAR_REGEX.test(text);
}

function hasDotSegment(pathname: string): boolean {
	return pathname
		.split("/")
		.some((segment) => segment === "." || segment === "..");
}

function normalizeRequestPathname(rawPathname: string): string | null {
	if (hasUnsafePathChars(rawPathname) || hasDotSegment(rawPathname)) {
		return null;
	}
	try {
		const decoded = decodeURIComponent(rawPathname);
		if (hasUnsafePathChars(decoded) || hasDotSegment(decoded)) return null;
		const collapsed = decoded.replace(/\/+/gu, "/");
		return collapsed.startsWith("/") ? collapsed : `/${collapsed}`;
	} catch {
		return null;
	}
}

function extractRelativeCatalogPath(normalizedPathname: string): string | null {
	if (!normalizedPathname.startsWith("/catalog-data/")) return null;
	const rel = normalizedPathname.slice("/catalog-data/".length);
	if (!rel) return null;
	if (rel.startsWith("/") || rel.endsWith("/")) return null;
	const segments = rel.split("/");
	return segments.some((s) => s.length === 0 || s === "." || s === "..")
		? null
		: segments.join("/");
}

function mimeForSiteAsset(rel: string): string | null {
	const lower = rel.toLowerCase();
	const hit = Object.entries(SITE_ALLOWED_MIME).find(([ext]) =>
		lower.endsWith(ext),
	);
	return hit ? hit[1] : null;
}

function siteSecurityModeForRel(rel: string): AssetSecurityMode {
	const lower = rel.toLowerCase();
	return lower.endsWith(".html") || lower.endsWith(".js")
		? "site-asset"
		: "site-static";
}

function resolveCatalogAsset(input: AssetPathInput): ResolvedAsset | null {
	const rel = extractRelativeCatalogPath(input.pathname);
	if (!rel) return null;
	const prefix = input.prefix.replace(/^\/+|\/+$/gu, "");
	const key = prefix ? `${prefix}/${rel}` : rel;

	if (rel === "catalog.json") {
		return {
			key,
			contentType: "application/json; charset=utf-8",
			securityMode: "shell",
			cacheControl: "no-store",
		};
	}
	if (rel.startsWith("cloud-docs/") && rel.endsWith(".html")) {
		return {
			key,
			contentType: "text/html; charset=utf-8",
			securityMode: "cloud-doc",
			cacheControl: "private, max-age=300",
		};
	}
	if (rel.startsWith("site/")) {
		const contentType = mimeForSiteAsset(rel);
		if (!contentType) return null;
		return {
			key,
			contentType,
			securityMode: siteSecurityModeForRel(rel),
			cacheControl: "private, max-age=300",
		};
	}
	return null;
}

function objectResponse(
	asset: ResolvedAsset,
	object: R2ObjectBodyLike,
): Response {
	return withSecurityHeaders(
		new Response(object.body, {
			status: 200,
			headers: {
				"Content-Type": asset.contentType,
				"Cache-Control": asset.cacheControl,
				ETag: object.httpEtag,
			},
		}),
		asset.securityMode,
	);
}

async function serveCatalogObject(
	input: AssetPathInput,
	env: CatalogWorkerEnv,
): Promise<Response> {
	const asset = resolveCatalogAsset(input);
	if (!asset) return errorResponse(400, "Invalid asset path");
	const object = await env.CATALOG_BUCKET.get(asset.key);
	return object
		? objectResponse(asset, object)
		: errorResponse(404, "Not found");
}

function assetSecurityModeForPath(pathname: string): AssetSecurityMode {
	return pathname === "/sandbox.html" || pathname === "/sandbox"
		? "sandbox-app"
		: "shell";
}

export async function handleCatalogWorkerRequest(
	request: Request,
	env: CatalogWorkerEnv,
): Promise<Response> {
	if (!READ_METHODS.has(request.method)) return methodNotAllowedResponse();
	const authFailure = await authorizeRequest(request, env);
	if (authFailure) return authFailure;

	const rawUrl = new URL(request.url);
	const pathname = normalizeRequestPathname(rawUrl.pathname);
	if (!pathname) return errorResponse(400, "Invalid request path");

	if (pathname === "/api/catalog/capabilities") return capabilitiesResponse();
	if (pathname === "/catalog-data" || pathname.startsWith("/catalog-data/")) {
		return serveCatalogObject(
			{ pathname, prefix: env.CATALOG_PREFIX ?? "latest" },
			env,
		);
	}
	return withSecurityHeaders(
		await env.ASSETS.fetch(request),
		assetSecurityModeForPath(pathname),
	);
}

export default {
	fetch: handleCatalogWorkerRequest,
};
