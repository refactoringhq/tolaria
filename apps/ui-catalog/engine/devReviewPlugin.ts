import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import type {
	CatalogPlatform,
	CatalogTheme,
	CatalogViewport,
} from "../scenarios/schema.ts";
import { approveBaseline, registerProposal } from "./baselineEngine.ts";
import { mergeCatalog } from "./manifestMerger.ts";

interface ApprovePayload {
	platform?: CatalogPlatform;
	screenKeys?: string[];
}

interface ProposalPayload {
	screenKey: string;
	viewport: CatalogViewport;
	theme: CatalogTheme;
	title: string;
	author: string;
	rationale: string;
	linearIssue?: string;
	imageBase64: string;
}

const MAX_BODY_BYTES = 16 * 1024 * 1024;

function readJsonBody<T>(req: IncomingMessage): Promise<T> {
	return new Promise((resolveBody, rejectBody) => {
		const chunks: Buffer[] = [];
		let total = 0;
		req.on("data", (chunk: Buffer) => {
			total += chunk.length;
			if (total > MAX_BODY_BYTES) {
				rejectBody(new Error("Request payload too large"));
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			try {
				const raw = Buffer.concat(chunks).toString("utf8");
				resolveBody((raw ? JSON.parse(raw) : {}) as T);
			} catch (err) {
				rejectBody(err);
			}
		});
		req.on("error", rejectBody);
	});
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
	res.statusCode = status;
	res.setHeader("Content-Type", "application/json; charset=utf-8");
	res.end(JSON.stringify(body));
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
			const body = await readJsonBody<ApprovePayload>(req);
			const result = await approveBaseline({
				catalogRoot,
				platform: body.platform,
				screenKeys: body.screenKeys,
			});
			sendJson(res, 200, result);
		},
	],
	[
		"POST /api/catalog/propose",
		async (catalogRoot, req, res) => {
			const body = await readJsonBody<ProposalPayload>(req);
			const base64 = body.imageBase64.replace(/^data:image\/png;base64,/u, "");
			const result = await registerProposal({
				catalogRoot,
				screenKey: body.screenKey,
				viewport: body.viewport,
				theme: body.theme,
				imageBytes: Buffer.from(base64, "base64"),
				title: body.title,
				author: body.author,
				rationale: body.rationale,
				linearIssue: body.linearIssue,
			});
			sendJson(res, 200, result);
		},
	],
	[
		"POST /api/catalog/refresh",
		async (catalogRoot, _req, res) => {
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
	const handler = ROUTE_HANDLERS.get(`${req.method ?? "GET"} ${req.url ?? ""}`);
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
