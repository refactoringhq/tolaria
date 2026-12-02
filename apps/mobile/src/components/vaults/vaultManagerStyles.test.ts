import { expect, it, vi } from "vitest";
import { mobileMetrics } from "../../ui/mobileMetrics";
import { mobilePalettes } from "../../ui/theme/mobilePalette";
import { MobileVaultManager } from "./MobileVaultManager";
import { createVaultManagerStyles } from "./vaultManagerStyles";

const mockStyles = vi.hoisted(() => ({
	conflictReviewContainer: { flex: 1, minHeight: 0 },
}));

vi.mock("react-native", () => ({
	ActivityIndicator: "ActivityIndicator",
	Keyboard: { dismiss: vi.fn() },
	StyleSheet: { create: (styles: unknown) => styles },
	View: "View",
}));
vi.mock("../../ui/theme/useMobileTheme", () => ({
	useMobileColors: () => ({ textInverse: "white" }),
	useMobileStyles: () => mockStyles,
}));
vi.mock("phosphor-react-native", () => ({ CloudArrowDown: "CloudArrowDown" }));
vi.mock("../ui/text", () => ({ Text: "Text" }));
vi.mock("../../i18n/mobileText", () => ({ mobileText: (key: string) => key }));
vi.mock("../../ui/MobileButton", () => ({ MobileButton: "MobileButton" }));
vi.mock("../../ui/MobileTextInput", () => ({
	MobileTextInput: "MobileTextInput",
}));
vi.mock("./MobileGitHubAccount", () => ({
	MobileGitHubAccount: "MobileGitHubAccount",
}));
vi.mock("./MobileGitControls", () => ({
	MobileGitControls: "MobileGitControls",
}));
vi.mock("./MobileSavedVaults", () => ({
	MobileSavedVaults: "MobileSavedVaults",
}));
vi.mock("./MobileConflictReview", () => ({
	MobileConflictReview: "MobileConflictReview",
}));
vi.mock("./MobileCloneProgress", () => ({
	MobileCloneProgress: "MobileCloneProgress",
}));

it("gives conflict review a bounded flex slot in the settings sheet", () => {
	const styles = createVaultManagerStyles(
		mobilePalettes.light,
		mobileMetrics[1],
	);
	expect(styles.conflictReviewContainer).toEqual({ flex: 1, minHeight: 0 });
});

it("bounds the manager when conflict review replaces the settings scroll view", () => {
	const manager = {
		conflictReview: { value: { files: [{ path: "note.md" }] } },
	};
	const element = MobileVaultManager({ manager } as never);
	expect(element.props.style).toBe(mockStyles.conflictReviewContainer);
});
