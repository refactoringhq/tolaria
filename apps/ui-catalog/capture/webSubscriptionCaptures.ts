import {
	type APIRequestContext,
	type Browser,
	expect,
	type Page,
} from "@playwright/test";
import { type FrontUser, GRANTEE, OWNER } from "../../web/tests/shareFront.ts";
import type { SubscriptionState } from "../../web/tests/shareFrontSubscription.ts";
import {
	type CaptureContext,
	createSeededNote,
	OPEN_MS,
	ownAddress,
	type SeededNote,
	sharedAddress,
	type WebStage,
} from "./webStage.ts";

/** How the subscription behind a vault is doing, as its owner and a member see it in the app. */

interface Visit {
	key: string;
	user: FrontUser;
	subscription: SubscriptionState;
	/** The start of the notice, which says that the page knows. */
	says: string;
	readOnly?: boolean;
}

const VISITS: readonly Visit[] = [
	{
		key: "plan.trial-ending",
		user: OWNER,
		subscription: "trialEnding",
		says: "Your trial ends in 2 days.",
	},
	{
		key: "plan.payment-notice",
		user: OWNER,
		subscription: "failed",
		says: "Payment failed.",
	},
	{
		key: "plan.ended-vault",
		user: OWNER,
		subscription: "ended",
		says: "Olive’s vault is read-only",
		readOnly: true,
	},
	{
		key: "plan.ended-member",
		user: GRANTEE,
		subscription: "ended",
		says: "Olive’s vault is read-only",
		readOnly: true,
	},
];

async function expectNotice(
	page: Page,
	{ says, readOnly }: Visit,
): Promise<void> {
	await expect(page.getByTestId("web-notice")).toContainText(says, {
		timeout: OPEN_MS,
	});
	const pill = page.getByTestId("read-only-pill").filter({ visible: true });
	await expect(pill).toHaveCount(readOnly ? 1 : 0);
}

const addressFor = (user: FrontUser, note: SeededNote) =>
	user === OWNER ? ownAddress(note) : sharedAddress(note);

export async function captureSubscription(
	stage: WebStage,
	browser: Browser,
	request: APIRequestContext,
	ctx: CaptureContext,
): Promise<void> {
	const note = await createSeededNote(
		request,
		"collaborative-roadmap",
		"Collaborative Roadmap",
	);
	stage.front.share(GRANTEE, "*", "editor");
	for (const visit of VISITS) {
		stage.front.setSubscription(visit.subscription);
		const page = await stage.openNote(
			{ browser, user: visit.user, ctx },
			addressFor(visit.user, note),
			note,
		);
		await expectNotice(page, visit);
		await stage.snap(page, visit.key, ctx);
		await page.context().close();
	}
}
