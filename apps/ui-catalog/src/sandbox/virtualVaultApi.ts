import type { Account } from "@/lib/account/accountTypes";
import {
	FILE_CAPABILITIES,
	PROTOCOL_VERSION,
	type VaultResponse,
} from "../../../../packages/protocol/src/index";
import {
	buildProtocolEntries,
	CHECKPOINT_BODIES,
	createVaultDescription,
} from "./fixtures/webFixtures.ts";
import { emitSandboxEvent } from "./sandboxBridge.ts";
import {
	buildVaultAccess,
	jsonResponse,
	parseJsonBody,
	textResponse,
	type VirtualRequest,
	type VirtualState,
} from "./virtualBackendState.ts";

function currentAccountResponse(state: VirtualState): Response {
	if (state.loggedOut) {
		return jsonResponse({ error: { code: "logged_out" } }, 401);
	}
	const account: Account = state.account.vault
		? {
				...state.account,
				vault: { ...state.account.vault, name: state.vaultName },
			}
		: state.account;
	return jsonResponse(account);
}

function handleVaultRename(state: VirtualState, bodyText: string): Response {
	if (state.renameError) {
		emitSandboxEvent("api:rename-vault-error", "simulated error");
		return jsonResponse({ error: { code: "failed" } }, 500);
	}
	const body = parseJsonBody<{ name?: string }>(bodyText);
	const nextName = body.name?.trim() || state.vaultName;
	state.vaultName = nextName;
	emitSandboxEvent("api:rename-vault", nextName);
	return jsonResponse({
		...createVaultDescription(false),
		name: nextName,
		owner: null,
	});
}

function handleVaultMetaRoute(
	state: VirtualState,
	req: VirtualRequest,
): Response | null {
	const { pathname } = req.url;
	if (pathname.startsWith("/api/vaults/")) {
		return req.method === "PATCH"
			? handleVaultRename(state, req.bodyText)
			: jsonResponse(createVaultDescription(state.endedSharedVault));
	}
	if (pathname.startsWith("/links/") && pathname.endsWith("/about")) {
		return jsonResponse({
			name: "Q1 Architecture Roadmap",
			owner: { userId: "u_alice", name: "Alice Rossi", email: null, github: null },
			readOnly: null,
			historyMonths: 1,
		});
	}
	return null;
}

export function handleAccountApi(
	state: VirtualState,
	req: VirtualRequest,
): Response | null {
	const { pathname } = req.url;
	if (pathname === "/api/account") return currentAccountResponse(state);
	if (pathname === "/auth/signout") {
		emitSandboxEvent("api:sign-out", "POST /auth/signout");
		return new Response(null, { status: 204 });
	}
	return handleVaultMetaRoute(state, req);
}

function handleVaultInfo(state: VirtualState): Response {
	if (state.accessMode === "revoked") {
		return jsonResponse({ error: { code: "forbidden" } }, 403);
	}
	const response: VaultResponse = {
		protocolVersion: PROTOCOL_VERSION,
		capabilities: FILE_CAPABILITIES.filter((cap) => cap !== "changes.feed"),
		vault: { name: state.vaultName, branch: "main", head: "sandbox-head" },
		collab: {
			available: false,
			path: "/v1/collab/docs",
			docFormat: "tolaria.blocknote/1",
			blocksFragment: "blocks",
			frontmatterField: "frontmatter",
			metaMap: "meta",
		},
		access: buildVaultAccess(state.accessMode),
	};
	return jsonResponse(response);
}

function handleEntries(state: VirtualState): Response {
	return jsonResponse({
		head: "sandbox-head",
		entries: buildProtocolEntries(state.files),
	});
}

function handleDeleted(state: VirtualState): Response {
	return jsonResponse({ notes: state.deleted, next: null });
}

function handleFilesList(state: VirtualState): Response {
	const files = [...state.files.entries()].map(([path, content]) => ({
		path,
		size: content.length,
		etag: "sandbox-etag-1",
	}));
	return jsonResponse({ head: "sandbox-head", files });
}

function handleRestore(state: VirtualState, bodyText: string): Response {
	const req = parseJsonBody<{ path: string; checkpoint: string }>(bodyText);
	const restoredBody =
		CHECKPOINT_BODIES[req.checkpoint] ?? `# Restored ${req.path}\n`;
	state.files.set(req.path, restoredBody);
	state.deleted = state.deleted.filter((item) => item.path !== req.path);
	emitSandboxEvent("api:restore", `${req.path} @ ${req.checkpoint}`);
	return jsonResponse({
		outcome: "restored",
		path: req.path,
		etag: "sandbox-etag-2",
		commit: "sandbox-restore",
		pushed: true,
	});
}

function handleHistoryRoute(
	state: VirtualState,
	route: string,
	url: URL,
): Response {
	const path = decodeURIComponent(route.slice("/v1/history/".length));
	const checkpoint = url.searchParams.get("checkpoint");
	if (checkpoint) {
		const content =
			CHECKPOINT_BODIES[checkpoint] ?? state.files.get(path) ?? `# ${path}\n`;
		return textResponse(content);
	}
	return jsonResponse({ path, checkpoints: state.checkpoints });
}

function handleFileRead(state: VirtualState, path: string): Response {
	const content = state.files.get(path);
	return content === undefined
		? jsonResponse({ error: { code: "not_found" } }, 404)
		: textResponse(content, 200, `doc_${path}`);
}

function handleFileWrite(
	state: VirtualState,
	path: string,
	bodyText: string,
): Response {
	state.files.set(path, bodyText);
	emitSandboxEvent("api:save-note", path);
	return jsonResponse({
		outcome: "updated",
		path,
		etag: "sandbox-etag-2",
		commit: "sandbox-save",
		pushed: true,
	});
}

function handleFileDelete(state: VirtualState, path: string): Response {
	state.files.delete(path);
	emitSandboxEvent("api:delete-note", path);
	return jsonResponse({ path, commit: "sandbox-del", pushed: true });
}

function handleFileRoute(
	state: VirtualState,
	route: string,
	req: VirtualRequest,
): Response | null {
	const path = decodeURIComponent(route.slice("/v1/files/".length));
	if (req.method === "GET") return handleFileRead(state, path);
	if (req.method === "PUT") return handleFileWrite(state, path, req.bodyText);
	if (req.method === "DELETE") return handleFileDelete(state, path);
	return null;
}

type VaultRouteHandler = (
	state: VirtualState,
	req: VirtualRequest,
) => Response;

const STATIC_V1_ROUTES = new Map<string, VaultRouteHandler>([
	["/v1/vault", (state) => handleVaultInfo(state)],
	["/v1/entries", (state) => handleEntries(state)],
	["/v1/deleted", (state) => handleDeleted(state)],
	["/v1/files", (state) => handleFilesList(state)],
	["/v1/restore", (state, req) => handleRestore(state, req.bodyText)],
]);

export function handleVaultProtocol(
	state: VirtualState,
	req: VirtualRequest,
): Response | null {
	const v1Index = req.url.pathname.indexOf("/v1/");
	if (v1Index < 0) return null;
	const route = req.url.pathname.slice(v1Index);

	const staticHandler = STATIC_V1_ROUTES.get(route);
	if (staticHandler) return staticHandler(state, req);
	if (route.startsWith("/v1/history/")) {
		return handleHistoryRoute(state, route, req.url);
	}
	if (route.startsWith("/v1/files/")) {
		return handleFileRoute(state, route, req);
	}
	return null;
}
