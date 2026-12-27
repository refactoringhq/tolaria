import { useEffect } from "react";
import { isTauri } from "../mock-tauri";
import type { DeepLinkVault } from "../utils/deepLinks";
import { notePathsMatch } from "../utils/notePathIdentity";

export interface PendingNavigation {
	absolutePath: string;
	relativePath: string;
	vault: DeepLinkVault;
}

export interface PendingPeerRoute {
	cancel: () => void;
}

type DeepLinkRouteMessage =
	| {
			type: "tolaria-deep-link-route-request";
			id: string;
			request: PendingNavigation;
	  }
	| { type: "tolaria-deep-link-route-claimed"; id: string };

const DEEP_LINK_ROUTE_CHANNEL = "tolaria-deep-link-routing";
const DEEP_LINK_ROUTE_FALLBACK_MS = 250;
let deepLinkRouteSequence = 0;

function createDeepLinkRouteChannel(): BroadcastChannel | null {
	if (typeof BroadcastChannel === "undefined") return null;
	return new BroadcastChannel(DEEP_LINK_ROUTE_CHANNEL);
}

function deepLinkRouteId(): string {
	if (
		typeof crypto !== "undefined" &&
		typeof crypto.randomUUID === "function"
	) {
		return crypto.randomUUID();
	}
	deepLinkRouteSequence += 1;
	return `${Date.now().toString(36)}-${deepLinkRouteSequence.toString(36)}`;
}

function isObject(value: unknown): value is object {
	return typeof value === "object" && value !== null;
}

function isRouteClaimMessage(
	message: unknown,
	id: string,
): message is Extract<
	DeepLinkRouteMessage,
	{ type: "tolaria-deep-link-route-claimed" }
> {
	if (!isObject(message)) return false;
	return (
		Reflect.get(message, "type") === "tolaria-deep-link-route-claimed" &&
		Reflect.get(message, "id") === id
	);
}

function routeRequestFromMessage(
	message: unknown,
): Extract<
	DeepLinkRouteMessage,
	{ type: "tolaria-deep-link-route-request" }
> | null {
	if (!isObject(message)) return null;
	if (Reflect.get(message, "type") !== "tolaria-deep-link-route-request")
		return null;
	const id = Reflect.get(message, "id");
	const request = Reflect.get(message, "request");
	if (typeof id !== "string" || !isObject(request)) return null;
	return {
		id,
		request: request as PendingNavigation,
		type: "tolaria-deep-link-route-request",
	};
}

function focusCurrentWindow(): void {
	if (typeof window !== "undefined") window.focus?.();
	if (!isTauri()) return;

	void import("@tauri-apps/api/window")
		.then(({ getCurrentWindow }) => getCurrentWindow().setFocus())
		.catch(() => {});
}

export function requestPeerDeepLinkRoute({
	onClaimed,
	onUnclaimed,
	request,
}: {
	onClaimed: () => void;
	onUnclaimed: () => void;
	request: PendingNavigation;
}): PendingPeerRoute | null {
	const channel = createDeepLinkRouteChannel();
	if (!channel) {
		onUnclaimed();
		return null;
	}

	const id = deepLinkRouteId();
	let settled = false;
	const finish = (callback: () => void) => {
		if (settled) return;
		settled = true;
		window.clearTimeout(timer);
		channel.close();
		callback();
	};
	const timer = window.setTimeout(
		() => finish(onUnclaimed),
		DEEP_LINK_ROUTE_FALLBACK_MS,
	);
	channel.onmessage = (event) => {
		if (isRouteClaimMessage(event.data, id)) finish(onClaimed);
	};
	channel.postMessage({
		type: "tolaria-deep-link-route-request",
		id,
		request,
	} satisfies DeepLinkRouteMessage);

	return {
		cancel: () => finish(() => {}),
	};
}

export function useDeepLinkPeerRouteListener({
	currentVaultPath,
	enabled,
	setPendingNavigation,
}: {
	currentVaultPath: string;
	enabled: boolean;
	setPendingNavigation: (request: PendingNavigation | null) => void;
}) {
	useEffect(() => {
		if (!enabled) return undefined;
		const channel = createDeepLinkRouteChannel();
		if (!channel) return undefined;

		channel.onmessage = (event) => {
			const message = routeRequestFromMessage(event.data);
			if (
				!message ||
				!notePathsMatch(currentVaultPath, message.request.vault.path)
			)
				return;

			setPendingNavigation(message.request);
			channel.postMessage({
				type: "tolaria-deep-link-route-claimed",
				id: message.id,
			} satisfies DeepLinkRouteMessage);
			focusCurrentWindow();
		};

		return () => channel.close();
	}, [currentVaultPath, enabled, setPendingNavigation]);
}
