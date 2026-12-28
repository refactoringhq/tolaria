// @vitest-environment jsdom
import { act, type ComponentProps, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MobileGitHubRepositories } from "./MobileGitHubRepositories";

type Props = {
	children?: ReactNode;
	label?: string;
	onPress?: () => void;
	disabled?: boolean;
	testID?: string;
};
const capture = vi.hoisted(() => vi.fn());
const openURL = vi.hoisted(() => vi.fn(async () => undefined));

function Surface({ children, testID }: Props) {
	return createElement("div", { "data-testid": testID }, children);
}

function Button({ children, label, onPress, testID, disabled }: Props) {
	return createElement(
		"button",
		{ type: "button", "data-testid": testID, onClick: onPress, disabled },
		children ?? label,
	);
}

vi.mock("react-native", () => ({
	ActivityIndicator: () => createElement("div", { "data-testid": "loading" }),
	FlatList: (props: { data: unknown[]; ListEmptyComponent?: ReactNode }) =>
		createElement(
			"div",
			null,
			props.data.length ? "repositories" : props.ListEmptyComponent,
		),
	KeyboardAvoidingView: Surface,
	Linking: { openURL },
	Modal: ({ children, visible }: Props & { visible: boolean }) =>
		visible ? createElement("div", null, children) : null,
	Platform: { OS: "ios" },
	StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
	View: Surface,
}));
vi.mock("phosphor-react-native", () => ({
	GitBranch: () => null,
	GithubLogo: () => null,
	Globe: () => null,
	LockKey: () => null,
	X: () => null,
}));
vi.mock("../../analytics/useMobileAnalytics", () => ({
	useMobileAnalytics: () => ({ capture }),
}));
vi.mock("../../ui/theme/useMobileTheme", () => ({
	useMobileStyles: (
		create: (
			colors: object,
			metrics: { size: (value: number) => number },
		) => unknown,
	) => ({
		mobileColors: {
			text: "#111",
			textMuted: "#666",
			primary: "#00f",
			border: "#ccc",
			overlay: "#000",
		},
		styles: (
			create as (
				colors: object,
				metrics: { size: (value: number) => number },
			) => { styles: unknown }
		)(
			{
				text: "#111",
				textMuted: "#666",
				primary: "#00f",
				border: "#ccc",
				overlay: "#000",
			},
			{ size: (value) => value },
		).styles,
	}),
}));
vi.mock("../../ui/MobileButton", () => ({ MobileButton: Button }));
vi.mock("../../ui/MobileIconButton", () => ({ MobileIconButton: Button }));
vi.mock("../../ui/MobilePanel", () => ({
	MobilePanel: Surface,
	MobileToolbar: Surface,
	MobileToolbarSpacer: () => null,
	MobileToolbarTitle: () => null,
}));
vi.mock("../../ui/MobileTextInput", () => ({
	MobileTextInput: (props: {
		onChangeText: (value: string) => void;
		testID?: string;
	}) =>
		createElement("input", {
			"data-testid": props.testID,
			onChange: (event: Event) =>
				props.onChangeText((event.target as HTMLInputElement).value),
		}),
}));
vi.mock("../ui/button", () => ({ Button }));
vi.mock("../ui/text", () => ({ Text: Surface }));
vi.mock("../../workspace/useMobileModalDismiss", () => ({
	useMobileModalDismiss: () => undefined,
}));

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;

beforeEach(() => {
	vi.clearAllMocks();
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	host = document.createElement("div");
	root = createRoot(host);
});

it("explains an empty GitHub access list and opens the App installation route", async () => {
	await render(accountFixture());
	await openPicker();
	expect(host.textContent).toContain(
		"No repositories are available to Tolaria.",
	);
	const configure = Array.from(
		host.querySelectorAll<HTMLButtonElement>("button"),
	).find((button) =>
		button.textContent?.includes("Configure repositories on GitHub"),
	);
	expect(configure?.textContent).toContain("Configure repositories on GitHub");
	await act(async () => configure?.click());
	expect(openURL).toHaveBeenCalledExactlyOnceWith(
		"https://github.com/apps/tolaria-md/installations/new",
	);
	expect(capture).toHaveBeenCalledExactlyOnceWith({
		name: "mobile_github_installations_opened",
	});
});

it("keeps search misses separate from an empty GitHub access list", async () => {
	await render(accountFixture());
	await openPicker();
	const input = host.querySelector<HTMLInputElement>(
		'[data-testid="github-repository-search"]',
	);
	if (!input) throw new Error("Repository search was not rendered");
	await act(async () => {
		Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set?.call(input, "missing");
		input.dispatchEvent(new Event("change", { bubbles: true }));
	});
	expect(host.textContent).toContain("No repositories match your search.");
	expect(host.textContent).not.toContain(
		"No repositories are available to Tolaria.",
	);
});

function accountFixture(): ComponentProps<
	typeof MobileGitHubRepositories
>["account"] {
	return {
		busy: false,
		code: null,
		configured: true,
		currentSession: vi.fn(async () => null),
		error: null,
		hasMore: false,
		loadRepositories: vi.fn(async () => undefined),
		needsGitHubAppReconnect: false,
		repositories: [],
		session: { login: "test-user", provider: "github-app" },
		signIn: vi.fn(async () => undefined),
		signOut: vi.fn(async () => undefined),
		cancelSignIn: vi.fn(),
	} as unknown as ComponentProps<typeof MobileGitHubRepositories>["account"];
}

function render(
	account: ComponentProps<typeof MobileGitHubRepositories>["account"],
) {
	return act(async () =>
		root.render(
			createElement(MobileGitHubRepositories, {
				account,
				clone: vi.fn(async () => undefined),
				disabled: false,
			}),
		),
	);
}

function openPicker() {
	return act(async () =>
		host.querySelector<HTMLButtonElement>("button")?.click(),
	);
}

afterEach(async () => {
	await act(async () => root.unmount());
	vi.unstubAllGlobals();
});
