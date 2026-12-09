// @vitest-environment jsdom
import { act, createElement, type ReactNode, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PhoneWorkspaceScreens } from "./PhoneWorkspaceScreens";
import { createPhoneWorkspaceScreenProps } from "./PhoneWorkspaceScreens.testSupport";

const back = vi.hoisted(() => ({ handlers: [] as (() => boolean)[] }));
const calls = vi.hoisted(() => ({
	sidebar: vi.fn(),
	list: vi.fn(),
	properties: vi.fn(),
	editor: vi.fn(),
}));
vi.mock("react-native", () => ({
	View: ({ children, testID }: { children?: ReactNode; testID?: string }) =>
		createElement("div", { "data-testid": testID }, children),
	StyleSheet: { create: (styles: object) => styles, hairlineWidth: 1 },
	BackHandler: {
		addEventListener: (_: string, handler: () => boolean) => {
			back.handlers.push(handler);
			return { remove: () => back.handlers.splice(back.handlers.indexOf(handler), 1) };
		},
	},
}));
vi.mock("phosphor-react-native", () => ({ List: () => null }));
vi.mock("../components/workspace/MobileNoteListPanel", () => ({
	MobileNoteListPanel: (props: Record<string, unknown>) => {
		calls.list(props);
		return createElement(
			"div",
			{ "data-testid": "phone-test-note-list" },
			props.leading as ReactNode,
		);
	},
}));
vi.mock("../ui/MobileIconButton", () => ({
	MobileIconButton: ({
		accessibilityLabel,
		children,
		onPress,
		testID,
	}: {
		accessibilityLabel: string;
		children?: ReactNode;
		onPress?: () => void;
		testID?: string;
	}) =>
		createElement(
			"button",
			{
				"aria-label": accessibilityLabel,
				"data-testid": testID,
				onClick: onPress,
				type: "button",
			},
			children,
		),
}));
vi.mock("../components/workspace/MobilePropertiesPanel", () => ({
	MobilePropertiesPanel: (props: Record<string, unknown>) => {
		calls.properties(props);
		return null;
	},
}));
vi.mock("../components/workspace/MobileWorkspaceSidebar", () => ({
	MobileWorkspaceSidebar: (props: { onOpenCommandPalette?: () => void }) => {
		calls.sidebar(props);
		return createElement("button", {
			type: "button",
			"data-testid": "sidebar-command-palette-action",
			onClick: props.onOpenCommandPalette,
		});
	},
}));
vi.mock("../ui/theme/useMobileTheme", () => ({
	useMobileStyles: () => ({
		mobileColors: { textMuted: "#777" },
		styles: { screen: {}, drawerRoot: {}, drawerPanel: {} },
	}),
}));
vi.mock("../workspace/mobileWorkspaceEmptyState", () => ({
	mobileWorkspaceHasNoVault: () => false,
}));
vi.mock("./usePhoneViewportWidth", () => ({
	usePhoneViewportWidth: () => 390,
}));
vi.mock("./PhoneScreenLayer", () => ({
	PhoneScreenLayer: ({
		active,
		children,
		testID,
	}: {
		active: boolean;
		children?: ReactNode;
		testID: string;
	}) =>
		createElement(
			"div",
			{ "data-active": String(active), "data-testid": testID },
			children,
		),
}));
vi.mock("./PhoneWorkspaceChrome", () => ({
	PhoneBackButton: () => null,
	PhoneTopBar: ({ children }: { children?: ReactNode }) =>
		createElement("header", null, children),
}));
vi.mock("./TabletEditorPanel", () => ({
	TabletEditorPanel: (props: Record<string, unknown>) => {
		calls.editor(props);
		return null;
	},
}));
vi.mock("./useMobileInspectorReferenceGroups", () => ({
	useMobileInspectorReferenceGroups: () => [],
}));

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
const openCommandPalette = vi.fn();

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.clearAllMocks();
	back.handlers.length = 0;
	host = document.createElement("div");
	root = createRoot(host);
});

afterEach(async () => {
	await act(async () => root.unmount());
	vi.unstubAllGlobals();
});

it("keeps command palette access in the sidebar and removes it from phone headers", async () => {
	await act(async () =>
		root.render(
			createElement(
				PhoneWorkspaceScreens,
				createPhoneWorkspaceScreenProps(openCommandPalette),
			),
		),
	);

	expect(
		host.querySelector('[data-testid="sidebar-command-palette-action"]'),
	).not.toBeNull();
	expect(calls.sidebar.mock.lastCall?.[0].onOpenCommandPalette).toBe(
		openCommandPalette,
	);
	await act(async () =>
		host
			.querySelector<HTMLButtonElement>(
				'[data-testid="sidebar-command-palette-action"]',
			)
			?.click(),
	);
	expect(openCommandPalette).toHaveBeenCalledOnce();
	expect(calls.list.mock.lastCall?.[0].leading).toBeDefined();
	expect(calls.list.mock.lastCall?.[0].bulkActions.primarySwipeAction).toBe(
		"organize",
	);
	expect(calls.list.mock.lastCall?.[0].scrollsToTop).toBe(true);
	expect(calls.editor.mock.lastCall?.[0].trailing).toBeUndefined();
	expect(calls.properties).toHaveBeenCalledOnce();
	expect(host.querySelectorAll('[aria-label="Command palette"]')).toHaveLength(
		0,
	);
});

it("opens the sidebar from the phone note-list header", async () => {
	const props = createPhoneWorkspaceScreenProps(openCommandPalette);
	function ControlledPhoneWorkspace() {
		const [phoneState, setPhoneState] = useState(props.phoneState);
		return createElement(PhoneWorkspaceScreens, {
			...props,
			phoneState,
			openSidebar: () => setPhoneState("sidebar"),
		});
	}

	await act(async () => root.render(createElement(ControlledPhoneWorkspace)));

	const button = host.querySelector<HTMLButtonElement>(
		'[data-testid="phone-note-list-sidebar-button"]',
	);
	expect(button?.getAttribute("aria-label")).toBe("Show sidebar");
	await act(async () => button?.click());
	expect(
		host
			.querySelector('[data-testid="phone-sidebar-slot"]')
			?.getAttribute("data-active"),
	).toBe("true");
	expect(
		host
			.querySelector('[data-testid="phone-list-slot"]')
			?.getAttribute("data-active"),
	).toBe("false");
	expect(calls.list.mock.lastCall?.[0].scrollsToTop).toBe(false);
	expect(calls.properties.mock.lastCall?.[0].scrollsToTop).toBe(false);
	expect(calls.editor.mock.lastCall?.[0].scrollsToTop).toBeUndefined();
});

it.each([
	["editor", "openList"],
	["list", "openSidebar"],
	["properties", "openEditor"],
] as const)("Android back from %s calls %s instead of leaving the app", async (phoneState, action) => {
	const props = {
		...createPhoneWorkspaceScreenProps(openCommandPalette),
		phoneState,
		openEditor: vi.fn(),
		openList: vi.fn(),
		openSidebar: vi.fn(),
	};
	await act(async () => root.render(createElement(PhoneWorkspaceScreens, props)));

	expect(back.handlers).toHaveLength(1);
	expect(back.handlers[0]()).toBe(true);
	expect(props[action]).toHaveBeenCalledOnce();
});

it("leaves Android back to the system on the sidebar", async () => {
	await act(async () =>
		root.render(
			createElement(PhoneWorkspaceScreens, {
				...createPhoneWorkspaceScreenProps(openCommandPalette),
				phoneState: "sidebar",
			}),
		),
	);

	expect(back.handlers).toHaveLength(0);
});
