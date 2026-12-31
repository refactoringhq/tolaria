import { useState } from "react";
import { type AppLocale, type TranslationKey, translate } from "../../lib/i18n";
import {
	revokeShareLink,
	type ShareLink,
	type ShareLinkRequest,
	setShareLink,
} from "../../lib/sharing/shareLinksApi";
import {
	trackShareLinkCopied,
	trackShareLinkRevoked,
	trackShareLinkSet,
} from "../../lib/sharing/sharingAnalytics";
import {
	forgetShareLink,
	rememberShareLink,
} from "../../lib/sharing/sharingStore";
import { writeClipboardText } from "../../utils/clipboardText";
import { afterFailure } from "./shareView";
import type { ShareFeedback } from "./useShareInvite";

async function set(request: ShareLinkRequest): Promise<null> {
	rememberShareLink(await setShareLink(request));
	trackShareLinkSet(request.role);
	return null;
}

async function turnOff({ id }: ShareLink): Promise<TranslationKey> {
	await revokeShareLink(id);
	forgetShareLink(id);
	trackShareLinkRevoked();
	return "sharing.link.revoked";
}

async function copy({ url, role }: ShareLink): Promise<TranslationKey> {
	await writeClipboardText(url);
	trackShareLinkCopied(role);
	return "sharing.link.copied";
}

/** What the owner can do with public links (TOL-431, TOL-674), one thing at a time, and how it went. */
export function useShareLinkActions(locale: AppLocale) {
	const [busy, setBusy] = useState(false);
	const [feedback, setFeedback] = useState<ShareFeedback | null>(null);

	const say = (kind: ShareFeedback["kind"], key: TranslationKey) =>
		setFeedback({ kind, text: translate(locale, key) });

	/** A change the dialog shows by itself needs no words. */
	const follow = async (change: Promise<TranslationKey | null>) => {
		setBusy(true);
		setFeedback(null);
		try {
			const done = await change;
			if (done) say("success", done);
		} catch (error) {
			say("error", await afterFailure(error));
		} finally {
			setBusy(false);
		}
	};

	return {
		busy,
		feedback,
		set: (request: ShareLinkRequest) => follow(set(request)),
		turnOff: (link: ShareLink) => follow(turnOff(link)),
		copy: (link: ShareLink) => follow(copy(link)),
	};
}

export type ShareLinkActions = ReturnType<typeof useShareLinkActions>;
