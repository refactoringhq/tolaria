import { type AppLocale, translate } from "../lib/i18n";
import type { DeepLinkBuildError, DeepLinkOpenError } from "../utils/deepLinks";

export function deepLinkOpenErrorMessage(
	error: DeepLinkOpenError,
	locale: AppLocale,
): string {
	const key = {
		ambiguous_vault: "deepLinks.error.ambiguousVault",
		invalid_scheme: "deepLinks.error.invalidScheme",
		malformed_url: "deepLinks.error.malformedUrl",
		missing_file: "deepLinks.error.missingFile",
		missing_path: "deepLinks.error.missingPath",
		missing_vault: "deepLinks.error.missingVault",
		unavailable_vault: "deepLinks.error.unavailableVault",
		unknown_vault: "deepLinks.error.unknownVault",
		unsafe_path: "deepLinks.error.unsafePath",
	} satisfies Record<DeepLinkOpenError, Parameters<typeof translate>[1]>;
	return translate(locale, key[error]);
}

export function deepLinkBuildErrorMessage(
	error: DeepLinkBuildError,
	locale: AppLocale,
): string {
	const key = {
		outside_vault: "deepLinks.error.outsideVault",
		unavailable_vault: "deepLinks.error.unavailableVault",
		unknown_vault: "deepLinks.error.unknownVault",
		unsafe_path: "deepLinks.error.unsafePath",
	} satisfies Record<DeepLinkBuildError, Parameters<typeof translate>[1]>;
	return translate(locale, key[error]);
}

export function errorDetail(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
