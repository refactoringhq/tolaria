import type { Browser, Page, TestInfo } from "@playwright/test";
import { COLLAB_TOKEN } from "../playwright.config";
import {
	type FrontUser,
	OWNER,
	type ShareFront,
	USER_COOKIE,
} from "./shareFront";
import { GATE_COOKIE } from "./shareFrontSessions";

/** What the hosted page holds instead of the server's token: the front adds the rights itself. */
const PLACEHOLDER_TOKEN = "via-share-front";

export interface HostedVisit {
	browser: Browser;
	testInfo: TestInfo;
	front: ShareFront;
	/** Whoever is logged in, or null for someone without a session. */
	user: FrontUser | null;
	/** Only the specs about what stays on the device let the offline service worker in. */
	serviceWorkers?: "allow" | "block";
}

/**
 * A window of the hosted version for one person, with the settings its front end puts into the
 * page. Close it with `closeHostedPages` after the test. Unless a spec asks for it, it runs without
 * the offline service worker, for the reason given in sharing.spec.ts.
 */
export async function hostedPage(visit: HostedVisit): Promise<Page> {
	const { browser, testInfo, front, user, serviceWorkers = "block" } = visit;
	const context = await browser.newContext({
		...testInfo.project.use,
		baseURL: front.origin,
		storageState: undefined,
		serviceWorkers,
	});
	const url = front.origin;
	await context.addCookies([{ name: GATE_COOKIE, value: "1", url }]);
	if (user)
		await context.addCookies([{ name: USER_COOKIE, value: user.userId, url }]);
	const token = user === OWNER ? COLLAB_TOKEN : PLACEHOLDER_TOKEN;
	await context.addInitScript((credential) => {
		const settings = {
			TOLARIA_HOSTED: true,
			TOLARIA_REMOTE_URL: window.location.origin,
			TOLARIA_REMOTE_TOKEN: credential,
		};
		Object.assign(window, settings);
		window.localStorage.setItem(
			"tolaria:claude-code-onboarding-dismissed",
			"1",
		);
	}, token);
	return context.newPage();
}

export async function closeHostedPages(browser: Browser): Promise<void> {
	for (const context of browser.contexts()) await context.close();
}
