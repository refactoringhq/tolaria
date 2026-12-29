const BLOCKED_WS_HOSTS = new Set(["localhost:9710", "localhost:9711", "127.0.0.1:9710", "127.0.0.1:9711"]);

function isLocalDevVaultPath(input: RequestInfo | URL): boolean {
	const rawUrl =
		typeof input === "string"
			? input
			: input instanceof URL
				? input.toString()
				: input.url;
	try {
		const url = new URL(rawUrl, window.location.origin);
		return url.pathname === "/api/vault/ping" || url.pathname.startsWith("/api/vault/");
	} catch {
		return false;
	}
}

function isBlockedBridgeSocket(rawUrl: string | URL): boolean {
	try {
		const parsed = new URL(String(rawUrl), window.location.href);
		return BLOCKED_WS_HOSTS.has(parsed.host);
	} catch {
		return false;
	}
}

class InertSandboxWebSocket extends EventTarget {
	static readonly CONNECTING = 0;
	static readonly OPEN = 1;
	static readonly CLOSING = 2;
	static readonly CLOSED = 3;

	readonly CONNECTING = 0;
	readonly OPEN = 1;
	readonly CLOSING = 2;
	readonly CLOSED = 3;
	readonly url: string;
	readonly protocol = "";
	readonly extensions = "";
	readonly bufferedAmount = 0;
	binaryType: BinaryType = "blob";
	readyState = 0;
	onopen: ((event: Event) => void) | null = null;
	onmessage: ((event: MessageEvent) => void) | null = null;
	onerror: ((event: Event) => void) | null = null;
	onclose: ((event: CloseEvent) => void) | null = null;

	constructor(url: string | URL) {
		super();
		this.url = String(url);
	}

	send(): void {
		// Inert sandbox stub: intentionally drops messages to local MCP ports.
	}

	close(): void {
		this.readyState = InertSandboxWebSocket.CLOSED;
	}
}

/**
 * Prevents the real Tolaria app shell from hitting local dev-vault HTTP probes
 * or localhost MCP WebSocket bridges when running inside the static UI Catalog
 * sandbox (vite preview or Cloudflare Workers).
 */
export function installSandboxNetworkGuard(): () => void {
	const originalFetch = window.fetch.bind(window);
	const OriginalWebSocket = window.WebSocket;

	window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
		if (isLocalDevVaultPath(input)) {
			throw new DOMException(
				"Catalog sandbox uses in-memory mock vault",
				"AbortError",
			);
		}
		return originalFetch(input, init);
	};

	const GuardedWebSocket = new Proxy(OriginalWebSocket, {
		construct(target, args: [string | URL, (string | string[])?], newTarget) {
			if (isBlockedBridgeSocket(args[0])) {
				return new InertSandboxWebSocket(args[0]) as unknown as WebSocket;
			}
			return Reflect.construct(target, args, newTarget);
		},
	});

	window.WebSocket = GuardedWebSocket;

	return () => {
		window.fetch = originalFetch;
		window.WebSocket = OriginalWebSocket;
	};
}
