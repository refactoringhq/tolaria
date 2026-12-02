import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { MobileAnalyticsEvent } from "../../analytics/mobileAnalytics";
import { useMobileAnalytics } from "../../analytics/useMobileAnalytics";
import { createGitHubAccountState } from "./githubAccountState";
import {
	beginGitHubSignIn,
	finishGitHubSignIn,
	listGitHubRepositories,
	refreshGitHubSession,
} from "./githubAuth";
import { resolveGitHubConfiguration } from "./githubClientId";
import {
	clearGitHubSession,
	readGitHubSession,
	saveGitHubSession,
} from "./githubSessionStore";

const config = resolveGitHubConfiguration(
	process.env.EXPO_PUBLIC_GITHUB_CLIENT_ID,
);

export function useGitHubAccount() {
	const analytics = useMobileAnalytics();
	const [account] = useState(() =>
		createGitHubAccountState({
			restore: readGitHubSession,
			save: saveGitHubSession,
			clear: clearGitHubSession,
			begin: (signal) =>
				beginGitHubSignIn(config.clientId, {
					request: fetch,
					signal,
					provider: config.provider,
				}),
			finish: (code, signal) =>
				finishGitHubSignIn(config.clientId, code, {
					request: fetch,
					signal,
					provider: config.provider,
				}),
			refresh: (session, signal) =>
				refreshGitHubSession(
					session,
					session.provider === "github-app"
						? config.clientId
						: config.legacyClientId,
					fetch,
					signal,
				),
			list: (session, page, signal) =>
				listGitHubRepositories(session, page, fetch, signal),
		}),
	);
	const state = useSyncExternalStore(
		account.subscribe,
		account.snapshot,
		account.snapshot,
	);
	useEffect(() => {
		void account.restore();
		return account.cancelSignIn;
	}, [account]);
	const signIn = useCallback(async () => {
		if (account.snapshot().busy) return;
		await account.signIn();
		captureSignInOutcome(account.snapshot(), analytics.capture);
	}, [account, analytics.capture]);
	return {
		...state,
		configured: Boolean(config.clientId.trim()),
		needsGitHubAppReconnect: Boolean(
			state.session &&
				config.appConfigured &&
				state.session.provider !== "github-app",
		),
		currentSession: account.currentSession,
		signIn,
		signOut: account.signOut,
		cancelSignIn: account.cancelSignIn,
		loadRepositories: account.loadRepositories,
	};
}

type SignInSnapshot = { session: unknown; error: string | null };
type Capture = (event: MobileAnalyticsEvent) => void;

export function captureSignInOutcome(
	snapshot: SignInSnapshot,
	capture: Capture,
) {
	if (snapshot.session) {
		capture({ name: "mobile_github_sign_in_completed", outcome: "success" });
		return;
	}
	if (!snapshot.error) {
		capture({ name: "mobile_github_sign_in_completed", outcome: "cancelled" });
		return;
	}
	capture({
		name: "mobile_github_sign_in_completed",
		outcome: "failed",
		failure_kind: signInFailureKind(snapshot.error),
	});
}

function signInFailureKind(
	error: string,
): "network" | "denied" | "timeout" | "unknown" {
	if (error === "mobile.vaults.networkFailed") return "network";
	if (error === "mobile.vaults.requestTimeout") return "timeout";
	if (error === "mobile.vaults.authFailed") return "denied";
	return "unknown";
}
