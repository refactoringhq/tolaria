import type { ReactNode } from "react";
import { useEndedVault } from "../../hooks/useCurrentVault";
import { useNetworkStatus } from "../../hooks/useNetworkStatus";
import {
	useWebSyncState,
	type WebSyncInputs,
} from "../../hooks/useWebSyncState";
import type { AppLocale } from "../../lib/i18n";
import type { PlacedPill } from "./pillPlacement";
import { ReadOnlyPill } from "./ReadOnlyPill";
import { isRemoteBrowserShell } from "./syncPillState";
import { WebSyncControl } from "./WebSyncControl";

/**
 * The pill, if there is something to say: a problem with the changes comes before the vault being
 * read-only (TOL-640). The cloud syncs by itself, so nothing shows while all is well.
 */
function usePill(inputs: WebSyncInputs, inBar: PlacedPill = {}): ReactNode {
	const { problem } = useWebSyncState(inputs);
	const ended = useEndedVault();
	const { locale } = inputs;
	if (problem)
		return <WebSyncControl problem={problem} locale={locale} {...inBar} />;
	return ended && <ReadOnlyPill locale={locale} inBar={inBar.inBar} />;
}

/** The pill on a line of its own, above the floating controls at the bottom of the sidebar. */
export function SidebarPill(inputs: WebSyncInputs) {
	const pill = usePill(inputs);
	if (!pill) return null;
	return (
		<div
			className="absolute start-3 bottom-full mb-2 flex max-w-[calc(100%-1.5rem)]"
			data-sidebar-pill=""
		>
			{pill}
		</div>
	);
}

/** The pill in the window's corner, for when no sidebar holds it. A phone says it in its top bar. */
export function WindowSyncPill(inputs: WebSyncInputs) {
	const pill = usePill(inputs);
	if (!pill) return null;
	return <div className="flex [html[data-phone-pane]_&]:hidden">{pill}</div>;
}

const IN_PHONE_BAR: PlacedPill = { inBar: true, testId: "phone-sync-status" };

function PhonePill({ locale }: { locale: AppLocale }) {
	const { isOffline } = useNetworkStatus();
	const pill = usePill({ isOffline, isReloading: false, locale }, IN_PHONE_BAR);
	return pill && <div className="ms-auto flex shrink-0">{pill}</div>;
}

/**
 * Sync problems for screen readers. The region stays mounted, as one that comes up together with
 * its text isn't read out, and where the pill is depends on the open panes.
 */
export function SyncAnnouncement(inputs: WebSyncInputs) {
	const { state, problem } = useWebSyncState(inputs);
	return (
		<span
			role="status"
			className="sr-only"
			data-sync={state}
			data-testid="sync-status"
		>
			{problem?.label}
		</span>
	);
}

/** The pill in a phone's top bar. */
export function PhoneSyncStatus({ locale }: { locale: AppLocale }) {
	return isRemoteBrowserShell() ? <PhonePill locale={locale} /> : null;
}
