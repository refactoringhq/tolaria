import { trackEvent } from "../lib/telemetry";
import { workspaceLabelFromVault } from "../utils/workspaces";
import {
	SectionHeading,
	SelectControl,
	SettingsGroup,
	SettingsRow,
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

const AI_ACCESS_LEVELS: readonly VaultAiAccess[] = [
	"shared",
	"isolated",
	"off",
];

function isVaultAiAccess(value: string): value is VaultAiAccess {
	return (AI_ACCESS_LEVELS as readonly string[]).includes(value);
}

function saveVaultAiAccess(
	path: string,
	aiAccess: VaultAiAccess,
	onUpdateWorkspaceIdentity: VaultAiAccessSettingsProps["onUpdateWorkspaceIdentity"],
) {
	onUpdateWorkspaceIdentity?.(path, { aiAccess });
	trackEvent("vault_ai_access_changed", { ai_access: aiAccess });
}

/** Per-vault AI access level: shared, isolated or off (ADR 0329, ADR 0330). */
export function VaultAiAccessSettings({
	t,
	vaults,
	onUpdateWorkspaceIdentity,
}: VaultAiAccessSettingsProps) {
	const editableVaults = vaults.filter((vault) => vault.path.trim() !== "");
	if (editableVaults.length === 0) return null;

	const options = AI_ACCESS_LEVELS.map((level) => ({
		value: level,
		label: t(`settings.vaultAiAccess.${level}`),
	}));

	return (
		<>
			<SectionHeading title={t("settings.vaultAiAccess.title")} />
			<p className="text-xs leading-5 text-muted-foreground">
				{t("settings.vaultAiAccess.description")}
			</p>
			<SettingsGroup>
				{editableVaults.map((vault, index) => {
					const label = workspaceLabelFromVault(vault);
					return (
						<SettingsRow
							key={vault.path}
							label={label}
							description={vault.path}
							controlWidth="compact"
						>
							<SelectControl
								value={vault.aiAccess ?? "shared"}
								options={options}
								ariaLabel={label}
								testId={`settings-vault-ai-access-${index}`}
								disabled={!onUpdateWorkspaceIdentity}
								onValueChange={(value) => {
									if (isVaultAiAccess(value))
										saveVaultAiAccess(
											vault.path,
											value,
											onUpdateWorkspaceIdentity,
										);
								}}
							/>
						</SettingsRow>
					);
				})}
			</SettingsGroup>
		</>
	);
}
