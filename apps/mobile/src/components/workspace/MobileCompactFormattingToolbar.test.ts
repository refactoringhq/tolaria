// @vitest-environment jsdom
import { act, type CSSProperties, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MobileCompactFormattingToolbar } from "./MobileCompactFormattingToolbar";

const native = vi.hoisted(() => ({
	os: "android",
	visible: false,
	bottom: 48,
	listeners: new Map<string, Set<() => void>>(),
}));

type SurfaceProps = {
	children?: ReactNode;
	style?: CSSProperties | CSSProperties[];
	testID?: string;
};

function Surface({ children, style, testID }: SurfaceProps) {
	return createElement(
		"div",
		{ style: Object.assign({}, ...[style].flat()), "data-testid": testID },
		children,
	);
}

vi.mock("react-native", () => ({
	View: Surface,
	ScrollView: Surface,
	Platform: {
		get OS() {
			return native.os;
		},
	},
	StyleSheet: {
		create: (styles: object) => styles,
		flatten: (styles: CSSProperties[]) => Object.assign({}, ...styles),
	},
	Keyboard: {
		isVisible: () => native.visible,
		dismiss: vi.fn(),
		scheduleLayoutAnimation: vi.fn(),
		addListener: (event: string, callback: () => void) => {
			const listeners = native.listeners.get(event) ?? new Set();
			listeners.add(callback);
			native.listeners.set(event, listeners);
			return { remove: () => listeners.delete(callback) };
		},
	},
}));
vi.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ bottom: native.bottom }),
}));
vi.mock("../../ui/theme/useMobileTheme", async () => {
	const { mobileMetrics } = await import("../../ui/mobileMetrics");
	const { mobilePalettes } = await import("../../ui/theme/mobilePalette");
	return {
		useMobileStyles: (factory: (colors: object, metrics: object) => object) =>
			factory(mobilePalettes.light, mobileMetrics[1.2]),
	};
});
vi.mock("../ui/button", () => ({ Button: Surface }));
vi.mock("../ui/text", () => ({ Text: Surface }));
vi.mock("../ui/dropdown-menu", () => ({
	DropdownMenu: Surface,
	DropdownMenuTrigger: Surface,
	DropdownMenuContent: Surface,
	DropdownMenuItem: Surface,
}));
vi.mock("./mobileFormattingCommands", () => ({ formattingCommands: [] }));
vi.mock("phosphor-react-native", () => ({
	CaretDown: () => null,
	Check: () => null,
	DotsThree: () => null,
	Keyboard: () => null,
	ListBullets: () => null,
	Plus: () => null,
	Table: () => null,
	TextH: () => null,
}));

const roots: ReturnType<typeof createRoot>[] = [];

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	Object.assign(native, { os: "android", visible: false, bottom: 48 });
	native.listeners.clear();
});

afterEach(async () => {
	for (const root of roots.splice(0)) await act(async () => root.unmount());
	vi.unstubAllGlobals();
});

it.each([
	["3-button", 48],
	["gesture", 24],
])(
	"keeps the Android formatting bar above the %s navigation bar and flush on the keyboard",
	async (_mode, bottom) => {
		native.bottom = bottom;
		const toolbar = await mountToolbar();
		const aboveBar = {
			height: "48px",
			paddingBottom: "0px",
			marginBottom: `${bottom}px`,
		};
		expect(frame(toolbar)).toEqual(aboveBar);
		for (let round = 0; round < 5; round += 1) {
			await keyboardEvent("keyboardDidShow");
			expect(frame(toolbar)).toEqual({
				height: "48px",
				paddingBottom: "0px",
				marginBottom: "0px",
			});
			await keyboardEvent("keyboardDidHide");
			expect(frame(toolbar)).toEqual(aboveBar);
		}
	},
);

it("keeps the iPhone formatting bar height through keyboard changes", async () => {
	Object.assign(native, { os: "ios", bottom: 34 });
	const toolbar = await mountToolbar();
	const centered = { height: "82px", paddingBottom: "0px", marginBottom: "" };
	expect(frame(toolbar)).toEqual(centered);
	await keyboardEvent("keyboardWillShow");
	expect(frame(toolbar)).toEqual(centered);
	await keyboardEvent("keyboardWillHide");
	expect(frame(toolbar)).toEqual(centered);
});

async function mountToolbar() {
	const host = document.createElement("div");
	const root = createRoot(host);
	roots.push(root);
	await act(async () =>
		root.render(
			createElement(MobileCompactFormattingToolbar, {
				actions: [],
				selected: [],
				inTable: false,
				onFormat: vi.fn(),
			}),
		),
	);
	const toolbar = host.querySelector<HTMLElement>(
		'[data-testid="editor-formatting-toolbar"]',
	);
	if (!toolbar) throw new Error("Missing formatting toolbar");
	return toolbar;
}

function frame(toolbar: HTMLElement) {
	return {
		height: toolbar.style.height,
		paddingBottom: toolbar.style.paddingBottom,
		marginBottom: toolbar.style.marginBottom,
	};
}

function keyboardEvent(event: string) {
	return act(async () => {
		for (const listener of native.listeners.get(event) ?? []) listener();
	});
}
