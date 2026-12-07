import { trackEvent } from "../lib/telemetry";
import { workspaceLabelFromVault } from "../utils/workspaces";
import {
	SectionHeading,
	SettingsGroup,
	SettingsSwitchRow,
} from "./SettingsControls";
import type { Translate } from "./settingsPanelModel";
import type { VaultAiAccess, VaultOption } from "./status-bar/types";

interface VaultAiAccessSettingsProps {
	t: Translate;
	vaults: VaultOption[];
	onUpdateWorkspaceIdentity?: (
		path: string,
		patch: Partial<VaultOption>,
	) => void;
}

function saveVaultAiAccess(
	path: string,
	aiAccess: VaultAiAccess,
	onUpdateWorkspaceIdentity: VaultAiAccessSettingsProps["onUpdateWorkspaceIdentity"],
) {
	onUpdateWorkspaceIdentity?.(path, { aiAccess });
	trackEvent("vault_ai_access_changed", { ai_access: aiAccess });
}

/** Per-vault switch that keeps AI agents and MCP tools out of a vault (ADR 0329). */
export function VaultAiAccessSettings({
	t,
	vaults,
	onUpdateWorkspaceIdentity,
}: VaultAiAccessSettingsProps) {
	const editableVaults = vaults.filter((vault) => vault.path.trim() !== "");
	if (editableVaults.length === 0) return null;

	return (
		<>
			<SectionHeading title={t("settings.vaultAiAccess.title")} />
			<p className="text-xs leading-5 text-muted-foreground">
				{t("settings.vaultAiAccess.description")}
			</p>
			<SettingsGroup>
				{editableVaults.map((vault) => (
					<SettingsSwitchRow
						key={vault.path}
						label={workspaceLabelFromVault(vault)}
						description={vault.path}
						checked={vault.aiAccess !== "off"}
						disabled={!onUpdateWorkspaceIdentity}
						onChange={(allowed) =>
							saveVaultAiAccess(
								vault.path,
								allowed ? "shared" : "off",
								onUpdateWorkspaceIdentity,
							)
						}
					/>
				))}
			</SettingsGroup>
		</>
	);
}
