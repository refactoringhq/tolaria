import { useShownVaultLabel } from "../../hooks/useCurrentVault";
import type { AppLocale } from "../../lib/i18n";
import type { SidebarSelection } from "../../types";

/** The list of the vault's own folder is called what the folder's row in the sidebar is called. */
export function useListTitle(
	title: string,
	selection: SidebarSelection,
	locale: AppLocale,
): string {
	const vaultLabel = useShownVaultLabel(title, locale);
	const isVaultFolder = selection.kind === "folder" && !selection.path.trim();
	return isVaultFolder ? vaultLabel : title;
}
