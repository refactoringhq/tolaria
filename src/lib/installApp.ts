import { useSyncExternalStore } from "react";
import { isAppleTouchDevice } from "./presenceIdentity";
import { trackEvent } from "./telemetry";

/**
 * Tolaria as an app of its own, with its own icon and window (TOL-195, TOL-678). A browser that can
 * install a site hands the page its question, and it waits here for the account menu (`ask`). On an
 * iPhone or iPad only the Share menu can do it (`share`).
 */
export type InstallWay = "ask" | "share" | "none";

interface InstallQuestion extends Event {
	prompt: () => Promise<unknown>;
	userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let question: InstallQuestion | null = null;
const readers = new Set<() => void>();

function keep(next: InstallQuestion | null): void {
	question = next;
	for (const read of readers) read();
}

/** Keeps the browser's question for the menu; without this some browsers open a banner by themselves. */
export function keepInstallQuestion(win: Window = window): void {
	win.addEventListener("beforeinstallprompt", (event) => {
		event.preventDefault();
		keep(event as InstallQuestion);
	});
	win.addEventListener("appinstalled", () => keep(null));
}

function runsAsApp(): boolean {
	const { standalone } = navigator as { standalone?: boolean };
	return (
		standalone === true ||
		window.matchMedia("(display-mode: standalone)").matches
	);
}

function wayNow(): InstallWay {
	if (question) return "ask";
	return isAppleTouchDevice(navigator) && !runsAsApp() ? "share" : "none";
}

function follow(read: () => void): () => void {
	readers.add(read);
	return () => readers.delete(read);
}

export function useInstallWay(): InstallWay {
	return useSyncExternalStore(follow, wayNow);
}

/** Opens the browser's question. It can be asked once; the browser hands over the next one itself. */
export async function askToInstall(): Promise<void> {
	const asked = question;
	if (!asked) return;
	keep(null);
	try {
		await asked.prompt();
		const { outcome } = await asked.userChoice;
		trackEvent("web_install_answered", { outcome });
	} catch (error) {
		console.warn("[install] The browser did not ask:", error);
	}
}
