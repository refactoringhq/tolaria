// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { SharedValue } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileNoteSwipeActions } from "./MobileNoteSwipeActions";

const checkProps = vi.hoisted(() => ({ size: 0 }));

type ActionCallbacks = {
	onArchive: () => void;
	onDelete: () => void;
	onFavorite: () => void;
};

vi.mock("phosphor-react-native", () => ({
	ArchiveIcon: () => createElement("span", { "data-testid": "archive-icon" }),
	CheckCircle: (props: { size?: number }) => {
		checkProps.size = props.size ?? 0;
		return createElement("span", { "data-testid": "organize-check-icon" });
	},
	Star: () => createElement("span", { "data-testid": "star-icon" }),
	Trash: () => createElement("span", { "data-testid": "trash-icon" }),
}));
vi.mock("react-native", () => ({
	StyleSheet: { create: (styles: unknown) => styles },
	Text: ({ children }: { children?: ReactNode }) =>
		createElement("span", { "data-testid": "visible-text" }, children),
}));
vi.mock("react-native-reanimated", () => ({
	useAnimatedStyle: (style: () => unknown) => style(),
	useDerivedValue: (value: () => unknown) => ({ get: value }),
	default: {
		View: ({
			children,
			testID,
			style,
		}: {
			children?: ReactNode;
			testID?: string;
			style?: { width?: number | string };
		}) =>
			createElement(
				"div",
				{ "data-testid": testID, "data-width": style?.width },
				children,
			),
	},
}));
vi.mock("../../qa/mobileMotionFrameProbe", () => ({
	useMobileMotionFrameProbe: () => null,
}));
vi.mock("../../i18n/mobileText", () => ({
	mobileText: (key: string) => key,
}));
vi.mock("../../ui/theme/useMobileTheme", () => ({
	useMobileStyles: (
		factory: (colors: Record<string, string>) => {
			styles: unknown;
			mobileColors: Record<string, string>;
		},
	) =>
		factory({
			textInverse: "#fff",
			primary: "#00f",
			green: "#0a0",
			danger: "#f00",
		}),
}));
vi.mock("../ui/button", () => ({
	Button: ({
		children,
		accessibilityLabel,
		testID,
		onPress,
	}: {
		children?: ReactNode;
		accessibilityLabel?: string;
		testID?: string;
		onPress?: () => void;
	}) =>
		createElement(
			"button",
			{
				type: "button",
				"aria-label": accessibilityLabel,
				"data-testid": testID,
				onClick: onPress,
			},
			children,
		),
}));

function shared<T>(value: T): SharedValue<T> {
	return {
		get: () => value,
		set: () => undefined,
		value,
		addListener: () => undefined,
		removeListener: () => undefined,
		modify: () => undefined,
	} as SharedValue<T>;
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	host = document.createElement("div");
	root = createRoot(host);
	checkProps.size = 0;
});

afterEach(async () => {
	await act(async () => root.unmount());
	vi.unstubAllGlobals();
});

async function renderActions(
	translation = -80,
	callbacks: Partial<ActionCallbacks> = {},
	primarySwipeAction: "archive" | "organize" = "organize",
) {
	await act(async () => {
		root.render(
			createElement(MobileNoteSwipeActions, {
				favorite: false,
				noteId: "note-1",
				onArchive: callbacks.onArchive ?? (() => undefined),
				onDelete: callbacks.onDelete ?? (() => undefined),
				onFavorite: callbacks.onFavorite ?? (() => undefined),
				onOrganize: () => undefined,
				primarySwipeAction,
				translation: shared(translation),
				width: shared(340),
			}),
		);
	});
}

describe("MobileNoteSwipeActions organize action", () => {
	it("keeps the action tray sized to its buttons instead of the full row", async () => {
		await renderActions(-216, {}, "archive");

		const tray = host.querySelector<HTMLDivElement>("[data-width]");
		expect(tray?.dataset.width).toBe("216");
	});

	it("shows only the check icon, with the label kept for accessibility", async () => {
		await renderActions();
		const organize = host.querySelector(
			'[data-testid="note-swipe-organize-note-1"]',
		);
		expect(organize).not.toBeNull();
		expect(organize?.getAttribute("aria-label")).toBe(
			"command.note.markOrganized",
		);
		expect(
			host.querySelector('[data-testid="organize-check-icon"]'),
		).not.toBeNull();
		expect(checkProps.size).toBe(24);
		expect(host.querySelector('[data-testid="visible-text"]')).toBeNull();
		expect(host.textContent).not.toContain("noteList.bulk.organize");
		expect(host.textContent).not.toContain("Organize selected notes");
	});

	it("stays icon-only when the organize action covers the full row", async () => {
		await renderActions(-340);
		const organize = host.querySelector(
			'[data-testid="note-swipe-organize-note-1"]',
		);
		expect(organize?.getAttribute("aria-label")).toBe(
			"command.note.markOrganized",
		);
		expect(host.querySelector('[data-testid="visible-text"]')).toBeNull();
		expect(host.textContent).not.toContain("noteList.bulk.organize");
	});

	it("keeps Star, Delete and Archive actions individually selectable", async () => {
		const onArchive = vi.fn();
		const onDelete = vi.fn();
		const onFavorite = vi.fn();
		await renderActions(-216, { onArchive, onDelete, onFavorite }, "archive");

		await act(async () => {
			host
				.querySelector<HTMLButtonElement>(
					'[data-testid="note-swipe-favorite-note-1"]',
				)
				?.click();
			host
				.querySelector<HTMLButtonElement>(
					'[data-testid="note-swipe-delete-note-1"]',
				)
				?.click();
			host
				.querySelector<HTMLButtonElement>(
					'[data-testid="note-swipe-archive-note-1"]',
				)
				?.click();
		});

		expect(onFavorite).toHaveBeenCalledOnce();
		expect(onDelete).toHaveBeenCalledOnce();
		expect(onArchive).toHaveBeenCalledOnce();
	});
});
