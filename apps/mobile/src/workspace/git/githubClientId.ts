const DEFAULT_GITHUB_APP_CLIENT_ID = "Iv23lik8DTFcmSSOl6Jn";
const LEGACY_GITHUB_OAUTH_CLIENT_ID = "Ov23liNOTXRjy9MZr0Fy";
export const GITHUB_APP_INSTALL_URL =
	"https://github.com/apps/tolaria-md/installations/new";

export function resolveGitHubClientId(override: string | undefined): string {
	return override?.trim() || DEFAULT_GITHUB_APP_CLIENT_ID;
}

export function resolveGitHubConfiguration(appClientId: string | undefined) {
	return {
		clientId: resolveGitHubClientId(appClientId),
		legacyClientId: LEGACY_GITHUB_OAUTH_CLIENT_ID,
		provider: "github-app" as const,
		appConfigured: true,
	};
}
