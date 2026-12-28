import { currentSharedVaultId } from "../sharing/sharedVaultLocation";
import {
	checkVaultAccess,
	getVaultAccess,
	isViewOnly,
	subscribeVaultAccess,
} from "../sharing/vaultAccess";
import { askNothing } from "./freshness";
import {
	getVaultDescription,
	refreshVaultDescription,
	subscribeVaultDescription,
} from "./vaultDescription";

/** Calls `changed` when what `read` says turns around; null, as long as nothing is known, never counts. */
function onTurn(
	subscribe: (listener: () => void) => () => void,
	read: () => boolean | null,
	changed: () => void,
): () => void {
	let known = read();
	return subscribe(() => {
		const next = read();
		const turned = known !== null && next !== null && next !== known;
		known = next ?? known;
		if (turned) changed();
	});
}

function hasEnded(): boolean | null {
	const vault = getVaultDescription();
	return vault && vault.readOnly !== null;
}

/** Not known while the server is asked what is left of a role. */
function canOnlyRead(): boolean | null {
	const access = getVaultAccess();
	return access.kind === "checking" ? null : isViewOnly(access);
}

/**
 * When the subscription behind a shared vault ends or is renewed, both what the vault says about
 * itself and what people may do in it change. Whichever is noticed first has the other one asked
 * for, so the page needs no reload (TOL-640). Answers how to stop.
 */
export function watchSharedVault(): () => void {
	if (!currentSharedVaultId()) return askNothing();
	const stops = [
		onTurn(subscribeVaultDescription, hasEnded, () => void checkVaultAccess()),
		onTurn(
			subscribeVaultAccess,
			canOnlyRead,
			() => void refreshVaultDescription(),
		),
	];
	return () => {
		for (const stop of stops) stop();
	};
}
