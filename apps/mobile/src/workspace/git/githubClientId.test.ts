import { expect, it } from "vitest";
import {
	GITHUB_APP_INSTALL_URL,
	resolveGitHubClientId,
	resolveGitHubConfiguration,
} from "./githubClientId";

it.each([undefined, "", " ", "\n\t"])(
	"uses the GitHub App client without local build configuration (%j)",
	(override) => {
		expect(resolveGitHubClientId(override)).toBe("Iv23lik8DTFcmSSOl6Jn");
	},
);

it("keeps an explicit public client ID override", () => {
	expect(resolveGitHubClientId("  public-test-client\n")).toBe(
		"public-test-client",
	);
});

it("uses the App for new sign-ins and retains the legacy client for existing sessions", () => {
	expect(resolveGitHubConfiguration(" app-client ")).toEqual({
		clientId: "app-client",
		legacyClientId: "Ov23liNOTXRjy9MZr0Fy",
		provider: "github-app",
		appConfigured: true,
	});
	expect(resolveGitHubConfiguration("  ")).toEqual({
		clientId: "Iv23lik8DTFcmSSOl6Jn",
		legacyClientId: "Ov23liNOTXRjy9MZr0Fy",
		provider: "github-app",
		appConfigured: true,
	});
});

it("opens the public GitHub App installation route", () => {
	expect(GITHUB_APP_INSTALL_URL).toBe(
		"https://github.com/apps/tolaria-md/installations/new",
	);
});
