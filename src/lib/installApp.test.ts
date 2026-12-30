import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askToInstall, keepInstallQuestion, useInstallWay } from "./installApp";
import { trackEvent } from "./telemetry";

vi.mock("./telemetry", () => ({ trackEvent: vi.fn() }));

const IPHONE =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAC =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

/** What a browser hands the page when it can install the site. */
function questionOf(outcome: "accepted" | "dismissed") {
	const prompt = vi.fn(async () => undefined);
	const event = new Event("beforeinstallprompt", { cancelable: true });
	return Object.assign(event, {
		prompt,
		userChoice: Promise.resolve({ outcome }),
	});
}

function onDevice(userAgent: string, maxTouchPoints = 0): void {
	vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
	Object.defineProperty(navigator, "maxTouchPoints", {
		configurable: true,
		value: maxTouchPoints,
	});
}

function asApp(standalone: boolean): void {
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: standalone && query === "(display-mode: standalone)",
	}));
}

keepInstallQuestion();

beforeEach(() => asApp(false));

afterEach(() => {
	act(() => {
		window.dispatchEvent(new Event("appinstalled"));
	});
	Reflect.deleteProperty(navigator, "maxTouchPoints");
	Reflect.deleteProperty(navigator, "standalone");
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.mocked(trackEvent).mockClear();
});

describe("a browser that can install Tolaria", () => {
	it("is asked from the menu, and opens nothing by itself", async () => {
		const { result } = renderHook(useInstallWay);
		expect(result.current).toBe("none");
		const question = questionOf("accepted");
		act(() => {
			window.dispatchEvent(question);
		});
		expect(question.defaultPrevented).toBe(true);
		expect(question.prompt).not.toHaveBeenCalled();
		expect(result.current).toBe("ask");

		await act(askToInstall);
		expect(question.prompt).toHaveBeenCalledOnce();
		expect(trackEvent).toHaveBeenCalledWith("web_install_answered", {
			outcome: "accepted",
		});
		expect(result.current).toBe("none");
	});

	it("can be asked again when it hands over another question", async () => {
		const { result } = renderHook(useInstallWay);
		act(() => {
			window.dispatchEvent(questionOf("dismissed"));
		});
		await act(askToInstall);
		expect(trackEvent).toHaveBeenCalledWith("web_install_answered", {
			outcome: "dismissed",
		});
		await act(askToInstall);
		expect(trackEvent).toHaveBeenCalledOnce();
		act(() => {
			window.dispatchEvent(questionOf("accepted"));
		});
		expect(result.current).toBe("ask");
	});

	it("isn't asked any more once Tolaria was installed another way", () => {
		const { result } = renderHook(useInstallWay);
		act(() => {
			window.dispatchEvent(questionOf("accepted"));
		});
		act(() => {
			window.dispatchEvent(new Event("appinstalled"));
		});
		expect(result.current).toBe("none");
	});

	it("may refuse to ask", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const question = questionOf("accepted");
		question.prompt.mockRejectedValue(new Error("Not now"));
		window.dispatchEvent(question);
		await askToInstall();
		expect(warn).toHaveBeenCalledOnce();
		expect(trackEvent).not.toHaveBeenCalled();
	});
});

describe("an iPhone or iPad", () => {
	it.each([
		["iPhone", IPHONE, 5],
		["iPad", MAC, 5],
	])("installs from the Share menu: %s", (_device, userAgent, touches) => {
		onDevice(userAgent, touches);
		expect(renderHook(useInstallWay).result.current).toBe("share");
	});

	it("has nothing to say where Tolaria already runs as an app", () => {
		onDevice(IPHONE, 5);
		asApp(true);
		expect(renderHook(useInstallWay).result.current).toBe("none");
		asApp(false);
		Object.defineProperty(navigator, "standalone", {
			configurable: true,
			value: true,
		});
		expect(renderHook(useInstallWay).result.current).toBe("none");
	});

	it("isn't a Mac", () => {
		onDevice(MAC);
		expect(renderHook(useInstallWay).result.current).toBe("none");
	});
});
