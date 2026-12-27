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

interface ResolvedAsset {
	key: string;
	contentType: string;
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

const SECURITY_HEADERS: Record<string, string> = {
	"X-Frame-Options": "DENY",
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "no-referrer",
	"X-Robots-Tag": "noindex, nofollow",
	"Content-Security-Policy":
		"default-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
};

const ALLOWED_R2_MIME: Readonly<Record<string, string>> = {
	".json": "application/json; charset=utf-8",
	".png": "image/png",
	".webp": "image/webp",
};

const READ_METHODS = new Set(["GET", "HEAD"]);
const CONTROL_CHAR_REGEX = /\p{Cc}/u;

function withSecurityHeaders(response: Response): Response {
	const headers = new Headers(response.headers);
	for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
		headers.set(key, value);
	}
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

function errorResponse(status: number, message: string): Response {
	return withSecurityHeaders(new Response(message, { status }));
}

function capabilitiesResponse(): Response {
	return withSecurityHeaders(
		new Response(JSON.stringify({ writable: false, mode: "cloudflare-r2" }), {
			status: 200,
			headers: {
				"Content-Type": "application/json; charset=utf-8",
				"Cache-Control": "no-store",
			},
		}),
	);
}

function methodNotAllowedResponse(): Response {
	return withSecurityHeaders(
		new Response("Method Not Allowed", {
			status: 405,
			headers: { Allow: "GET, HEAD" },
		}),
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

function hasForbiddenChars(text: string): boolean {
	return (
		!text ||
		text.startsWith("/") ||
		text.includes("\\") ||
		CONTROL_CHAR_REGEX.test(text)
	);
}

function isInvalidSegment(segment: string): boolean {
	return segment.length === 0 || segment === "." || segment === "..";
}

function safeDecodeRelativePath(
	input: Pick<AssetPathInput, "pathname">,
): string | null {
	const rawRel = input.pathname.slice("/catalog-data/".length);
	if (hasForbiddenChars(rawRel)) return null;
	try {
		const decoded = decodeURIComponent(rawRel);
		if (hasForbiddenChars(decoded)) return null;
		const segments = decoded.split("/");
		return segments.some(isInvalidSegment) ? null : segments.join("/");
	} catch {
		return null;
	}
}

function mimeForAllowedKey(key: string): string | null {
	const hit = Object.entries(ALLOWED_R2_MIME).find(([ext]) =>
		key.endsWith(ext),
	);
	return hit ? hit[1] : null;
}

function resolveCatalogAsset(input: AssetPathInput): ResolvedAsset | null {
	const rel = safeDecodeRelativePath(input);
	if (!rel) return null;
	const prefix = input.prefix.replace(/^\/+|\/+$/gu, "");
	const key = prefix ? `${prefix}/${rel}` : rel;
	const contentType = mimeForAllowedKey(key);
	return contentType ? { key, contentType } : null;
}

function objectResponse(
	asset: ResolvedAsset,
	object: R2ObjectBodyLike,
): Response {
	const cacheControl = asset.key.endsWith("catalog.json")
		? "no-store"
		: "private, max-age=300";
	return withSecurityHeaders(
		new Response(object.body, {
			status: 200,
			headers: {
				"Content-Type": asset.contentType,
				"Cache-Control": cacheControl,
				ETag: object.httpEtag,
			},
		}),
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

export async function handleCatalogWorkerRequest(
	request: Request,
	env: CatalogWorkerEnv,
): Promise<Response> {
	if (!READ_METHODS.has(request.method)) return methodNotAllowedResponse();
	const authFailure = await authorizeRequest(request, env);
	if (authFailure) return authFailure;

	const { pathname } = new URL(request.url);
	if (pathname === "/api/catalog/capabilities") return capabilitiesResponse();
	if (pathname.startsWith("/catalog-data/")) {
		return serveCatalogObject(
			{ pathname, prefix: env.CATALOG_PREFIX ?? "latest" },
			env,
		);
	}
	return withSecurityHeaders(await env.ASSETS.fetch(request));
}

export default {
	fetch: handleCatalogWorkerRequest,
};
