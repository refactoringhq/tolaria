// Keep control messages separate from the snapshot channel. The persisted
// store treats messages without a snapshot as requests to reread storage.
const SIGNALS = "tolaria-ai-workspace-context-signals";
type Signal = "available" | "request";

function openSignals(receive: (signal: unknown) => void) {
	if (typeof BroadcastChannel !== "undefined") {
		const channel = new BroadcastChannel(SIGNALS);
		channel.onmessage = (event) => receive(event.data);
		return {
			send: (signal: Signal) => channel.postMessage(signal),
			close: () => channel.close(),
		};
	}
	const onStorage = (event: StorageEvent) => {
		if (event.key === SIGNALS) receive(event.newValue);
	};
	window.addEventListener("storage", onStorage);
	return {
		send(signal: Signal) {
			try {
				localStorage.setItem(SIGNALS, signal);
				localStorage.removeItem(SIGNALS);
			} catch {
				// Cross-window storage is best effort when unavailable or full.
			}
		},
		close: () => window.removeEventListener("storage", onStorage),
	};
}

export function offerWorkspaceContext(publish: () => void, delay: number) {
	// A single snapshot reaches all receivers, including concurrent requests.
	let pending: ReturnType<typeof setTimeout> | undefined;
	const signals = openSignals((signal) => {
		if (signal !== "request" || pending !== undefined) return;
		clearTimeout(announce);
		pending = setTimeout(() => {
			pending = undefined;
			publish();
		}, 0);
	});
	const announce = setTimeout(() => signals.send("available"), delay);
	return () => {
		clearTimeout(announce);
		clearTimeout(pending);
		signals.close();
	};
}

export function requestWorkspaceContext() {
	const request = () => signals.send("request");
	const signals = openSignals((signal) => {
		if (signal === "available") request();
	});
	request();
	window.addEventListener("pageshow", request);
	return () => {
		window.removeEventListener("pageshow", request);
		signals.close();
	};
}
