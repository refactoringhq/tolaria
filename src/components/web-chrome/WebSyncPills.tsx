import { useNetworkStatus } from "../../hooks/useNetworkStatus";
import {
	useWebSyncState,
	type WebSyncInputs,
} from "../../hooks/useWebSyncState";
import type { AppLocale } from "../../lib/i18n";
import { isRemoteBrowserShell } from "./syncPillState";
import { WebSyncControl } from "./WebSyncControl";

const WINDOW_CORNER = "calc(2 * var(--workspace-inset))";

/**
 * A sync problem, on a line of its own above the floating controls at the bottom of the
 * sidebar. The cloud syncs by itself, so nothing shows while all is well.
 */
export function SidebarSyncProblem(inputs: WebSyncInputs) {
	const { problem } = useWebSyncState(inputs);
	if (!problem) return null;
	return (
		<div
			className="absolute start-3 bottom-full mb-2 flex max-w-[calc(100%-1.5rem)]"
			data-sync-problem=""
		>
			<WebSyncControl problem={problem} locale={inputs.locale} />
		</div>
	);
}

/**
 * The pill in the window's bottom corner, opposite the AI button, for when no sidebar holds
 * it. A phone says it in its top bar.
 */
export function WindowSyncPill(inputs: WebSyncInputs) {
	const { problem } = useWebSyncState(inputs);
	if (!problem) return null;
	return (
		<div
			className="absolute z-30 flex [html[data-phone-pane]_&]:hidden"
			style={{ insetInlineStart: WINDOW_CORNER, bottom: WINDOW_CORNER }}
		>
			<WebSyncControl problem={problem} locale={inputs.locale} />
		</div>
	);
}

function PhoneSyncProblem({ locale }: { locale: AppLocale }) {
	const { isOffline } = useNetworkStatus();
	const { problem } = useWebSyncState({
		isOffline,
		isReloading: false,
		locale,
	});
	if (!problem) return null;
	return (
		<div className="ms-auto flex shrink-0">
			<WebSyncControl
				problem={problem}
				locale={locale}
				inBar
				testId="phone-sync-status"
			/>
		</div>
	);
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

/** What a phone's top bar says about syncing: only a problem, as the panes have no room for more. */
export function PhoneSyncStatus({ locale }: { locale: AppLocale }) {
	return isRemoteBrowserShell() ? <PhoneSyncProblem locale={locale} /> : null;
}
