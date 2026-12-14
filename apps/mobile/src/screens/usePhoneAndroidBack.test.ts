// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PhoneWorkspaceState } from "./phoneWorkspaceTransitions";
import {
	type PhoneBackHandlers,
	usePhoneAndroidBack,
} from "./usePhoneAndroidBack";

const platform = vi.hoisted(() => ({ OS: "android" }));
const back = vi.hoisted(() => ({
	listen:
		vi.fn<(name: string, listener: () => boolean) => { remove: () => void }>(),
	remove: vi.fn(),
}));
const modal = vi.hoisted(() => ({ open: false, dismiss: vi.fn(() => true) }));
vi.mock("react-native", () => ({
	Platform: platform,
	BackHandler: { addEventListener: back.listen },
}));
vi.mock("../workspace/useMobileModalDismiss", () => ({
	dismissTopMobileModal: modal.dismiss,
	mobileModalOpen: () => modal.open,
}));

const cleanups: (() => void)[] = [];
beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	back.listen.mockImplementation(() => ({ remove: back.remove }));
});
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	vi.clearAllMocks();
	vi.unstubAllGlobals();
	platform.OS = "android";
	modal.open = false;
});

it("keeps the app open and shows the note list when Back is pressed in the editor", async () => {
	const probe = harness();
	await probe.render("editor");
	expect(probe.pressBack()).toBe(true);
	expect(probe.handlers.showList).toHaveBeenCalledOnce();
});

it("shows the previous note while wikilink history exists, then the note list", async () => {
	const probe = harness();
	await probe.render("editor", 1);
	expect(probe.pressBack()).toBe(true);
	expect(probe.handlers.previousNote).toHaveBeenCalledOnce();
	await probe.render("editor", 0);
	expect(probe.pressBack()).toBe(true);
	expect(probe.handlers.showList).toHaveBeenCalledOnce();
});

it("shows the editor from properties and the note list from the sidebar", async () => {
	const probe = harness();
	await probe.render("properties");
	probe.pressBack();
	expect(probe.handlers.showEditor).toHaveBeenCalledOnce();
	await probe.render("sidebar");
	probe.pressBack();
	expect(probe.handlers.showList).toHaveBeenCalledOnce();
});

it("lets Android exit the app with one Back press from the note list", async () => {
	const probe = harness();
	await probe.render("list", 2);
	expect(probe.pressBack()).toBe(false);
	expect(
		Object.values(probe.handlers).some((handler) => handler.mock.calls.length),
	).toBe(false);
});

it("closes only the open sheet and leaves the editor in place", async () => {
	const probe = harness();
	await probe.render("editor", 1);
	modal.open = true;
	expect(probe.pressBack()).toBe(true);
	expect(modal.dismiss).toHaveBeenCalledOnce();
	expect(probe.handlers.previousNote).not.toHaveBeenCalled();
	expect(probe.handlers.showList).not.toHaveBeenCalled();
});

it("registers one handler for the workspace and removes it on unmount", async () => {
	const probe = harness();
	await probe.render("list");
	await probe.render("editor");
	await probe.render("sidebar");
	expect(back.listen).toHaveBeenCalledOnce();
	expect(back.listen.mock.calls[0]?.[0]).toBe("hardwareBackPress");
	probe.unmount();
	expect(back.remove).toHaveBeenCalledOnce();
});

it("leaves iOS Back handling untouched", async () => {
	platform.OS = "ios";
	await harness().render("editor");
	expect(back.listen).not.toHaveBeenCalled();
});

function harness() {
	const root = createRoot(document.createElement("div"));
	const handlers = {
		previousNote: vi.fn(),
		showEditor: vi.fn(),
		showList: vi.fn(),
	};
	let mounted = true;
	const unmount = () => {
		if (!mounted) return;
		mounted = false;
		act(() => root.unmount());
	};
	cleanups.push(unmount);
	function Probe(props: PhoneBackHandlers) {
		usePhoneAndroidBack(props);
		return null;
	}
	return {
		handlers,
		unmount,
		pressBack: () => {
			let handled = false;
			act(() => {
				handled = back.listen.mock.calls[0]?.[1]() ?? false;
			});
			return handled;
		},
		render: (phoneState: PhoneWorkspaceState, wikilinkHistoryLength = 0) =>
			act(async () =>
				root.render(
					createElement(Probe, {
						...handlers,
						phoneState,
						wikilinkHistoryLength,
					}),
				),
			),
	};
}
