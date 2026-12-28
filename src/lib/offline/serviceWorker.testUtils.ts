import { vi } from "vitest";
import { FakeCacheStorage } from "./fakeCacheStorage.testUtils";
import { shellCacheName } from "./offlineCachePolicy";
import {
	installOfflineServiceWorker,
	type OfflineServiceWorkerScope,
} from "./serviceWorkerRuntime";

export const ORIGIN = "https://tolaria.test";
export const VERSION = "build-1";
export const NOTE_URL = `${ORIGIN}/v1/files/notes/a.md`;

type Listener = (event: unknown) => void;
type FetchHandler = (request: Request) => Promise<Response>;

export const networkDown: FetchHandler = async () => {
	throw new TypeError("Failed to fetch");
};

export function requestOf(input: Request | string): Request {
	return typeof input === "string" ? new Request(input) : input;
}

/** The service worker in a browser whose network answers every address with its path. */
export function createWorker(precacheUrls: string[] = []) {
	const caches = new FakeCacheStorage();
	const listeners = new Map<string, Listener>();
	let network: FetchHandler = async (request) =>
		new Response(`network:${new URL(request.url).pathname}`);
	const fetch = vi.fn((input: Request | string) => network(requestOf(input)));
	const scope = {
		caches: caches.asCacheStorage(),
		crypto: globalThis.crypto,
		location: { origin: ORIGIN },
		clients: { claim: vi.fn(async () => {}) },
		fetch,
		skipWaiting: vi.fn(async () => {}),
		addEventListener: (type: string, listener: Listener) =>
			listeners.set(type, listener),
	} as unknown as OfflineServiceWorkerScope;
	installOfflineServiceWorker(scope, { version: VERSION, precacheUrls });

	async function lifecycle(
		type: "install" | "activate" | "message",
		data?: unknown,
	): Promise<void> {
		const waits: Promise<unknown>[] = [];
		listeners.get(type)?.({
			data,
			waitUntil: (promise: Promise<unknown>) => waits.push(promise),
		});
		await Promise.all(waits);
	}

	async function request(input: Request): Promise<Response | null> {
		const waits: Promise<unknown>[] = [];
		const responses: Promise<Response>[] = [];
		listeners.get("fetch")?.({
			request: input,
			respondWith: (response: Promise<Response>) => responses.push(response),
			waitUntil: (promise: Promise<unknown>) => waits.push(promise),
		});
		const response = (await responses.at(0)) ?? null;
		await Promise.all(waits);
		return response;
	}

	return {
		caches,
		fetch,
		scope,
		lifecycle,
		request,
		/** The addresses the current build's shell is kept under. */
		shellUrls: () => [
			...(caches.stores.get(shellCacheName(VERSION))?.entries.keys() ?? []),
		],
		setNetwork: (handler: FetchHandler) => {
			network = handler;
		},
	};
}

export function asAccount(url: string, token: string): Request {
	return new Request(url, { headers: { authorization: `Bearer ${token}` } });
}

/** A page load, which a script can't make itself. */
export function navigation(url: string, method = "GET"): Request {
	return { method, url, mode: "navigate", headers: new Headers() } as Request;
}

/** What a browser hands on after it followed a redirect to `url`. */
export function redirectedTo(url: string, body: string): Response {
	return Object.defineProperties(new Response(body), {
		redirected: { value: true },
		url: { value: url },
	});
}
