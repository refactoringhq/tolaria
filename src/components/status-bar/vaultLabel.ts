import { type AppLocale, translate } from "../../lib/i18n";
import { workspaceLabelFromVault } from "../../utils/workspaces";
import type { VaultOption } from "./types";

/** The name of the vault at `path`, as the sidebar's header shows it. */
export function vaultLabelAt(
	vaults: readonly VaultOption[],
	path: string,
	locale: AppLocale,
): string {
	const vault = vaults.find((option) => option.path === path);
	return vault?.label
		? workspaceLabelFromVault(vault)
		: translate(locale, "status.vault.default");
}
