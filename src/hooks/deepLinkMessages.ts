import { type AppLocale, translate } from "../lib/i18n";
import type { DeepLinkBuildError, DeepLinkOpenError } from "../utils/deepLinks";

type DeepLinkError = DeepLinkOpenError | DeepLinkBuildError;
type MessageKey = Parameters<typeof translate>[1];

const EVERY_MESSAGE = {
	ambiguous_vault: "deepLinks.error.ambiguousVault",
	invalid_scheme: "deepLinks.error.invalidScheme",
	malformed_url: "deepLinks.error.malformedUrl",
	missing_file: "deepLinks.error.missingFile",
	missing_path: "deepLinks.error.missingPath",
	missing_vault: "deepLinks.error.missingVault",
	outside_vault: "deepLinks.error.outsideVault",
	unavailable_vault: "deepLinks.error.unavailableVault",
	unknown_vault: "deepLinks.error.unknownVault",
	unsafe_path: "deepLinks.error.unsafePath",
} satisfies Record<DeepLinkError, MessageKey>;

const MESSAGES = new Map<string, MessageKey>(Object.entries(EVERY_MESSAGE));

/** Why a link can't be opened, or why there is none for a note. */
export function deepLinkErrorMessage(
	error: DeepLinkError,
	locale: AppLocale,
): string {
	return translate(locale, MESSAGES.get(error) ?? EVERY_MESSAGE.malformed_url);
}

export function errorDetail(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
