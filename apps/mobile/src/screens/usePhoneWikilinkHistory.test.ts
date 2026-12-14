// @vitest-environment jsdom
import { act, createElement, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MobileNote } from "../workspace/mobileWorkspaceModel";
import type { PhoneWorkspaceState } from "./phoneWorkspaceTransitions";
import {
	type PhoneEditorBack,
	phoneEditorBackAction,
	usePhoneWikilinkHistory,
} from "./usePhoneWikilinkHistory";

const notes = [
	{ id: "welcome.md", path: "welcome.md", title: "Welcome" },
	{ id: "second.md", path: "second.md", title: "Second" },
] as MobileNote[];

const cleanups: (() => void)[] = [];
beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	vi.unstubAllGlobals();
});

it("records the source note when a wikilink is followed and returns to it", async () => {
	const probe = harness(true);
	await probe.render("editor");
	act(() => probe.current().navigate("second"));
	expect(probe.onSelectNote).toHaveBeenLastCalledWith("second.md");
	expect(probe.current().historyLength).toBe(1);
	act(() => probe.current().back());
	expect(probe.onSelectNote).toHaveBeenLastCalledWith("welcome.md");
	expect(probe.current().historyLength).toBe(0);
});

it("ignores missing and self wikilinks", async () => {
	const probe = harness(true);
	await probe.render("editor");
	act(() => probe.current().navigate("missing"));
	act(() => probe.current().navigate("welcome"));
	expect(probe.onSelectNote).not.toHaveBeenCalled();
	expect(probe.current().historyLength).toBe(0);
});

it("forgets wikilink history once the Android note list shows", async () => {
	const probe = harness(true);
	await probe.render("editor");
	act(() => probe.current().navigate("second"));
	await probe.render("list");
	expect(probe.current().historyLength).toBe(0);
});

it("keeps iOS wikilink history when the note list shows", async () => {
	const probe = harness(false);
	await probe.render("editor");
	act(() => probe.current().navigate("second"));
	await probe.render("list");
	expect(probe.current().historyLength).toBe(1);
});

it("picks the editor back arrow action", () => {
	const openList = vi.fn();
	const back = vi.fn();
	const base: PhoneEditorBack = {
		alwaysVisible: false,
		back,
		historyLength: 0,
		navigate: vi.fn(),
	};
	expect(phoneEditorBackAction(base, openList)).toBeUndefined();
	expect(
		phoneEditorBackAction({ ...base, alwaysVisible: true }, openList),
	).toBe(openList);
	expect(phoneEditorBackAction({ ...base, historyLength: 2 }, openList)).toBe(
		back,
	);
});

function harness(alwaysVisible: boolean) {
	const root = createRoot(document.createElement("div"));
	const onSelectNote = vi.fn();
	const results: PhoneEditorBack[] = [];
	const report = (result: PhoneEditorBack) => results.push(result);
	cleanups.push(() => act(() => root.unmount()));
	function Probe({ phoneState }: { phoneState: PhoneWorkspaceState }) {
		const result = usePhoneWikilinkHistory({
			alwaysVisible,
			controller: { onSelectNote, selectedNote: notes[0] } as never,
			phoneState,
			suggestionNotes: notes,
		});
		useLayoutEffect(() => {
			report(result);
		});
		return null;
	}
	return {
		current: () => results.at(-1) as PhoneEditorBack,
		onSelectNote,
		render: (phoneState: PhoneWorkspaceState) =>
			act(async () => root.render(createElement(Probe, { phoneState }))),
	};
}
