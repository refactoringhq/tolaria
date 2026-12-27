import { isWebBuild } from "../../utils/webBuild";
import { getAccount } from "../account/accountStore";
import { isHostedFront } from "../account/hostedFront";
import {
	currentSharedVaultId,
	currentVaultBasePath,
	isPublicLinkPage,
	sharedVaultHref,
} from "./sharedVaultLocation";

/** In a browser every note has an address. The desktop app hands out `tolaria://` links instead. */
export function hasWebAddresses(): boolean {
	return isWebBuild() || isHostedFront();
}

/** The page that opens the note for whoever may read it, named by its vault where it has an id. */
function notePage(notePath: string): string {
	if (isPublicLinkPage()) return `${currentVaultBasePath()}/`;
	const vaultId = currentSharedVaultId() ?? getAccount().account?.vault?.id;
	return vaultId
		? sharedVaultHref(vaultId, notePath)
		: `/?${new URLSearchParams({ note: notePath })}`;
}

/** The address to hand on for the note at `notePath` of this page's vault. */
export function noteAddress(notePath: string): string {
	return `${window.location.origin}${notePage(notePath)}`;
}
