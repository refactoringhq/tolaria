import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import type {
	CatalogPlatform,
	CatalogTheme,
	CatalogViewport,
} from "../scenarios/schema.ts";
import { approveBaseline, registerProposal } from "./baselineEngine.ts";
import { mergeCatalog } from "./manifestMerger.ts";
import {
	assertValidPlatform,
	assertValidTheme,
	assertValidViewport,
} from "./pathSafety.ts";

interface ApprovePayload {
	platform?: CatalogPlatform;
	screenKeys?: string[];
}

interface ProposalPayload {
	screenKey?: unknown;
	viewport?: unknown;
	theme?: unknown;
	title?: unknown;
	author?: unknown;
	rationale?: unknown;
	linearIssue?: unknown;
	imageBase64?: unknown;
}

const MAX_BODY_BYTES = 16 * 1024 * 1024;
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function isLoopbackOrigin(origin: string): boolean {
	try {
		const parsed = new URL(origin);
		return parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname);
	} catch {
		return false;
	}
}

const ALLOWED_FETCH_SITES = new Set(["same-origin", "none"]);

function isAllowedFetchSite(header: string | string[] | undefined): boolean {
	if (!header) return true;
	return typeof header === "string" && ALLOWED_FETCH_SITES.has(header);
}

function assertLocalJsonPost(req: IncomingMessage): void {
	if (!isAllowedFetchSite(req.headers["sec-fetch-site"])) {
		throw new Error("Cross-site mutation requests are forbidden");
	}
	const origin = req.headers.origin;
	if (origin && !isLoopbackOrigin(origin)) {
		throw new Error("Untrusted request origin");
	}
	const contentType = String(req.headers["content-type"] ?? "");
	if (!contentType.toLowerCase().includes("application/json")) {
		throw new Error("Content-Type must be application/json");
	}
}

function readJsonBody<T>(req: IncomingMessage): Promise<T> {
	return new Promise((resolveBody, rejectBody) => {
		const chunks: Buffer[] = [];
		let total = 0;
		let settled = false;

		const fail = (err: Error) => {
			if (settled) return;
			settled = true;
			req.destroy();
			rejectBody(err);
		};

		req.on("data", (chunk: Buffer) => {
			if (settled) return;
			total += chunk.length;
			if (total > MAX_BODY_BYTES) {
				fail(new Error("Request payload too large"));
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			if (settled) return;
			settled = true;
			try {
				const raw = Buffer.concat(chunks).toString("utf8");
				resolveBody((raw ? JSON.parse(raw) : {}) as T);
			} catch (err) {
				rejectBody(err);
			}
		});
		req.on("error", (err) => fail(err));
	});
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
	res.statusCode = status;
	res.setHeader("Content-Type", "application/json; charset=utf-8");
	res.end(JSON.stringify(body));
}

function requireNonEmptyString(value: unknown, label: string): string {
	if (typeof value !== "string" || !value) {
		throw new Error(`${label} is required`);
	}
	return value;
}

function readOptionalString(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function parseProposalPayload(body: ProposalPayload): {
	screenKey: string;
	viewport: CatalogViewport;
	theme: CatalogTheme;
	imageBytes: Buffer;
	title: string;
	author: string;
	rationale: string;
	linearIssue?: string;
} {
	const screenKey = requireNonEmptyString(body.screenKey, "screenKey");
	const rawImage = requireNonEmptyString(body.imageBase64, "imageBase64");
	const base64 = rawImage.replace(/^data:image\/png;base64,/u, "");
	return {
		screenKey,
		viewport: assertValidViewport(body.viewport),
		theme: assertValidTheme(body.theme),
		imageBytes: Buffer.from(base64, "base64"),
		title: readOptionalString(body.title),
		author: readOptionalString(body.author),
		rationale: readOptionalString(body.rationale),
		linearIssue: readOptionalString(body.linearIssue) || undefined,
	};
}

type RouteHandler = (
	catalogRoot: string,
	req: IncomingMessage,
	res: ServerResponse,
) => Promise<void>;

const ROUTE_HANDLERS = new Map<string, RouteHandler>([
	[
		"GET /api/catalog/capabilities",
		async (_root, _req, res) => {
			sendJson(res, 200, { writable: true, mode: "local-dev" });
		},
	],
	[
		"POST /api/catalog/approve",
		async (catalogRoot, req, res) => {
			assertLocalJsonPost(req);
			const body = await readJsonBody<ApprovePayload>(req);
			const platform =
				body.platform !== undefined
					? assertValidPlatform(body.platform)
					: undefined;
			const screenKeys = Array.isArray(body.screenKeys)
				? body.screenKeys.filter((k): k is string => typeof k === "string")
				: undefined;
			const result = await approveBaseline({
				catalogRoot,
				platform,
				screenKeys,
			});
			sendJson(res, 200, result);
		},
	],
	[
		"POST /api/catalog/propose",
		async (catalogRoot, req, res) => {
			assertLocalJsonPost(req);
			const body = await readJsonBody<ProposalPayload>(req);
			const parsed = parseProposalPayload(body);
			const result = await registerProposal({ catalogRoot, ...parsed });
			sendJson(res, 200, result);
		},
	],
	[
		"POST /api/catalog/refresh",
		async (catalogRoot, req, res) => {
			assertLocalJsonPost(req);
			const manifest = await mergeCatalog({ catalogRoot });
			sendJson(res, 200, { manifest });
		},
	],
]);

async function handleReviewRequest(
	catalogRoot: string,
	req: IncomingMessage,
	res: ServerResponse,
): Promise<boolean> {
	const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
	const handler = ROUTE_HANDLERS.get(`${req.method ?? "GET"} ${pathname}`);
	if (!handler) return false;
	await handler(catalogRoot, req, res);
	return true;
}

export function catalogDevReviewPlugin(catalogRoot: string): Plugin {
	return {
		name: "tolaria-ui-catalog-review-api",
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				if (!req.url?.startsWith("/api/catalog/")) {
					next();
					return;
				}
				handleReviewRequest(catalogRoot, req, res)
					.then((handled) => {
						if (!handled) next();
					})
					.catch((error: unknown) => {
						sendJson(res, 400, {
							error: error instanceof Error ? error.message : String(error),
						});
					});
			});
		},
	};
}
