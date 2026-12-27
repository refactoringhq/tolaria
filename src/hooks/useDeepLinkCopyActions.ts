import { useCallback } from "react";
import { type AppLocale, translate } from "../lib/i18n";
import { hasWebAddresses, noteAddress } from "../lib/sharing/noteAddress";
import { trackEvent } from "../lib/telemetry";
import type { VaultEntry } from "../types";
import { writeClipboardText } from "../utils/clipboardText";
import {
	buildTolariaDeepLinkForEntry,
	type DeepLinkBuildError,
	type DeepLinkVault,
} from "../utils/deepLinks";
import { notePathsMatch } from "../utils/notePathIdentity";
import { routeNotePath } from "../utils/webRoute";
import { vaultPathForEntry } from "../utils/workspaces";
import {
	deepLinkBuildErrorMessage,
	deepLinkOpenErrorMessage,
	errorDetail,
} from "./deepLinkMessages";

interface DeepLinkCopyActionsConfig {
	activeEntry: VaultEntry | null;
	currentVaultPath: string;
	entries: VaultEntry[];
	knownVaults: DeepLinkVault[];
	locale: AppLocale;
	setToastMessage: (message: string) => void;
}

interface CopyEntryDeepLinkContext {
	currentVaultPath: string;
	knownVaults: DeepLinkVault[];
	locale: AppLocale;
	setToastMessage: (message: string) => void;
}

function reportDeepLinkCopyFailure(
	context: CopyEntryDeepLinkContext,
	error: unknown,
) {
	context.setToastMessage(
		translate(context.locale, "deepLinks.error.copyFailed", {
			detail: errorDetail(error),
		}),
	);
	trackEvent("deep_link_copied", {
		outcome: "failed",
		reason: "clipboard_failed",
	});
}

type NoteLink =
	| { ok: true; url: string }
	| { ok: false; error: DeepLinkBuildError };

/** The note's page in a browser, or a link that opens the desktop app. */
function linkToEntry(
	{ currentVaultPath, knownVaults }: CopyEntryDeepLinkContext,
	entry: VaultEntry,
): NoteLink {
	const vaultPath = vaultPathForEntry(entry, currentVaultPath);
	if (!hasWebAddresses())
		return buildTolariaDeepLinkForEntry({
			entry,
			vaultPath,
			vaults: knownVaults,
		});
	const notePath = routeNotePath({ notePath: entry.path, vaultPath });
	return notePath
		? { ok: true, url: noteAddress(notePath) }
		: { ok: false, error: "outside_vault" };
}

function copyEntryDeepLinkWith(
	context: CopyEntryDeepLinkContext,
	entry: VaultEntry,
) {
	const { locale, setToastMessage } = context;
	const result = linkToEntry(context, entry);
	if (!result.ok) {
		setToastMessage(deepLinkBuildErrorMessage(result.error, locale));
		trackEvent("deep_link_copied", {
			outcome: "failed",
			reason: result.error,
		});
		return;
	}

	void writeClipboardText(result.url)
		.then(() => {
			setToastMessage(
				translate(
					locale,
					hasWebAddresses() ? "sharing.link.copied" : "deepLinks.copied",
				),
			);
			trackEvent("deep_link_copied", { outcome: "success" });
		})
		.catch((error) => reportDeepLinkCopyFailure(context, error));
}

export function useDeepLinkCopyActions({
	activeEntry,
	currentVaultPath,
	entries,
	knownVaults,
	locale,
	setToastMessage,
}: DeepLinkCopyActionsConfig) {
	const copyEntryDeepLink = useCallback(
		(entry: VaultEntry) => {
			copyEntryDeepLinkWith(
				{ currentVaultPath, knownVaults, locale, setToastMessage },
				entry,
			);
		},
		[currentVaultPath, knownVaults, locale, setToastMessage],
	);

	const copyPathDeepLink = useCallback(
		(path: string) => {
			const entry = entries.find((candidate) =>
				notePathsMatch(candidate.path, path),
			);
			if (!entry) {
				setToastMessage(deepLinkOpenErrorMessage("missing_file", locale));
				return;
			}
			copyEntryDeepLink(entry);
		},
		[copyEntryDeepLink, entries, locale, setToastMessage],
	);

	const copyActiveDeepLink = useCallback(() => {
		if (!activeEntry) return;
		copyEntryDeepLink(activeEntry);
	}, [activeEntry, copyEntryDeepLink]);

	return {
		copyActiveDeepLink,
		copyEntryDeepLink,
		copyPathDeepLink,
	};
}
