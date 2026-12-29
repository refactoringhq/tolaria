import { resetAccountForTests } from "@/lib/account/accountStore";
import { resetVaultDescriptionForTests } from "@/lib/account/vaultDescription";
import { resetSharingForTests } from "@/lib/sharing/sharingStore";
import { resetVaultAccessForTests } from "@/lib/sharing/vaultAccess";
import { emitSandboxEvent } from "./sandboxBridge.ts";
import {
	createVirtualState,
	type VirtualBackendOptions,
	type VirtualRequest,
} from "./virtualBackendState.ts";
import { handleShareApi } from "./virtualShareApi.ts";
import { handleAccountApi, handleVaultProtocol } from "./virtualVaultApi.ts";

export type { VirtualBackendOptions } from "./virtualBackendState.ts";

function resolveRequestUrl(input: RequestInfo | URL): URL {
	const rawUrl =
		typeof input === "string"
			? input
			: input instanceof URL
				? input.toString()
				: input.url;
	return new URL(rawUrl, window.location.origin);
}

async function normalizeRequest(
	input: RequestInfo | URL,
	init?: RequestInit,
): Promise<VirtualRequest> {
	const url = resolveRequestUrl(input);
	const rawMethod =
		init?.method ?? (input instanceof Request ? input.method : "GET");
	const method = rawMethod.toUpperCase();
	if (typeof init?.body === "string") {
		return { method, url, bodyText: init.body };
	}
	const hasRequestBody =
		input instanceof Request && method !== "GET" && method !== "HEAD";
	const bodyText = hasRequestBody ? await input.clone().text() : "";
	return { method, url, bodyText };
}

function interceptLinkClick(event: MouseEvent): void {
	const anchor =
		event.target instanceof Element ? event.target.closest("a[href]") : null;
	const href = anchor?.getAttribute("href") ?? "";
	if (!href || href.startsWith("#")) return;
	event.preventDefault();
	emitSandboxEvent("navigate", href);
}

function interceptFormSubmit(event: SubmitEvent): void {
	const form = event.target instanceof HTMLFormElement ? event.target : null;
	const action = form?.getAttribute("action");
	if (!form || !action) return;
	event.preventDefault();
	emitSandboxEvent("form-submit", `${form.method.toUpperCase()} ${action}`);
}

function installNavigationGuards(): () => void {
	document.addEventListener("click", interceptLinkClick, true);
	document.addEventListener("submit", interceptFormSubmit, true);
	return () => {
		document.removeEventListener("click", interceptLinkClick, true);
		document.removeEventListener("submit", interceptFormSubmit, true);
	};
}

export function installVirtualHostedBackend(
	options: VirtualBackendOptions,
): () => void {
	const state = createVirtualState(options);
	const originalFetch = window.fetch.bind(window);
	const win = window as unknown as Record<string, unknown>;
	const prev = {
		hosted: win.TOLARIA_HOSTED,
		url: win.TOLARIA_REMOTE_URL,
		token: win.TOLARIA_REMOTE_TOKEN,
	};

	win.TOLARIA_HOSTED = true;
	win.TOLARIA_REMOTE_URL = window.location.origin;
	win.TOLARIA_REMOTE_TOKEN = "catalog-sandbox-token";

	resetAccountForTests();
	resetSharingForTests();
	resetVaultAccessForTests();
	resetVaultDescriptionForTests();

	window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
		const req = await normalizeRequest(input, init);
		const handled =
			handleAccountApi(state, req) ??
			handleShareApi(state, req) ??
			handleVaultProtocol(state, req);
		return handled ?? originalFetch(input, init);
	};

	const removeNavGuards = installNavigationGuards();
	return () => {
		removeNavGuards();
		window.fetch = originalFetch;
		win.TOLARIA_HOSTED = prev.hosted;
		win.TOLARIA_REMOTE_URL = prev.url;
		win.TOLARIA_REMOTE_TOKEN = prev.token;
	};
}
