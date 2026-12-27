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

export interface CatalogWorkerEnv {
	ASSETS: AssetsBindingLike;
	CATALOG_BUCKET: R2BucketLike;
	REQUIRE_ACCESS?: string;
	CATALOG_PREFIX?: string;
}

const SECURITY_HEADERS: Record<string, string> = {
	"X-Frame-Options": "DENY",
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "no-referrer",
	"X-Robots-Tag": "noindex, nofollow",
	"Content-Security-Policy":
		"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
};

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

function hasValidAccessHeader(
	request: Request,
	env: CatalogWorkerEnv,
): boolean {
	if (env.REQUIRE_ACCESS === "false") return true;
	const email = request.headers.get("CF-Access-Authenticated-User-Email");
	const jwt = request.headers.get("CF-Access-Jwt-Assertion");
	return Boolean(email && jwt);
}

interface AssetPathRequest {
	pathname: string;
	prefix: string;
}

function isUnsafePath(rel: string): boolean {
	if (!rel || rel.startsWith("/")) return true;
	return rel.includes("..") || rel.includes("\\");
}

function sanitizeR2Key({ pathname, prefix }: AssetPathRequest): string | null {
	const rel = pathname.slice("/catalog-data/".length);
	if (isUnsafePath(rel)) return null;
	return `${prefix}/${rel}`;
}

function metadataForObject(key: string, object: R2ObjectBodyLike): Headers {
	const contentType =
		object.httpMetadata?.contentType ??
		(key.endsWith(".json")
			? "application/json; charset=utf-8"
			: key.endsWith(".png")
				? "image/png"
				: key.endsWith(".webp")
					? "image/webp"
					: "application/octet-stream");
	const cacheControl = key.endsWith("catalog.json")
		? "no-store"
		: "private, max-age=300";
	return new Headers({
		"Content-Type": contentType,
		"Cache-Control": cacheControl,
		ETag: object.httpEtag,
	});
}

async function serveCatalogObject(
	pathname: string,
	env: CatalogWorkerEnv,
): Promise<Response> {
	const key = sanitizeR2Key({
		pathname,
		prefix: env.CATALOG_PREFIX ?? "latest",
	});
	if (!key) {
		return withSecurityHeaders(
			new Response("Invalid asset path", { status: 400 }),
		);
	}
	const object = await env.CATALOG_BUCKET.get(key);
	if (!object) {
		return withSecurityHeaders(new Response("Not found", { status: 404 }));
	}
	return withSecurityHeaders(
		new Response(object.body, {
			status: 200,
			headers: metadataForObject(key, object),
		}),
	);
}

export async function handleCatalogWorkerRequest(
	request: Request,
	env: CatalogWorkerEnv,
): Promise<Response> {
	if (!hasValidAccessHeader(request, env)) {
		return withSecurityHeaders(
			new Response("Cloudflare Access authentication required.", {
				status: 401,
			}),
		);
	}
	const { pathname } = new URL(request.url);
	if (pathname === "/api/catalog/capabilities") {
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
	if (pathname.startsWith("/catalog-data/")) {
		return serveCatalogObject(pathname, env);
	}
	const assetResponse = await env.ASSETS.fetch(request);
	return withSecurityHeaders(assetResponse);
}

export default {
	fetch: handleCatalogWorkerRequest,
};
