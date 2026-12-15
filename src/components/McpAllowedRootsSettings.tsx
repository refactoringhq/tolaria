import { FolderSimplePlus, Trash as Trash2 } from "@phosphor-icons/react";
import { pickFolder } from "../utils/vault-dialog";
import { SettingsGroup, SettingsGroupItem } from "./SettingsControls";
import type { Translate } from "./settingsPanelModel";
import { Button } from "./ui/button";

interface McpAllowedRootsSettingsProps {
	t: Translate;
	roots: string[];
	onChange: (roots: string[]) => void;
	pickRoot?: (title: string) => Promise<string | null>;
}

/** Folders where AI clients may attach or clone vaults through MCP. */
export function McpAllowedRootsSettings({
	t,
	roots,
	onChange,
	pickRoot = pickFolder,
}: McpAllowedRootsSettingsProps) {
	const addRoot = async () => {
		const picked = await pickRoot(t("settings.aiAgents.allowedRoots.pick"));
		if (picked && !roots.includes(picked)) onChange([...roots, picked]);
	};

	return (
		<SettingsGroup>
			<SettingsGroupItem testId="settings-mcp-allowed-roots">
				<div className="space-y-1">
					<div className="text-sm font-medium text-foreground">
						{t("settings.aiAgents.allowedRoots.title")}
					</div>
					<div className="text-xs leading-5 text-muted-foreground">
						{t("settings.aiAgents.allowedRoots.description")}
					</div>
				</div>
				<ul className="mt-3 space-y-2">
					{roots.length === 0 ? (
						<li className="text-xs text-muted-foreground">
							{t("settings.aiAgents.allowedRoots.empty")}
						</li>
					) : (
						roots.map((root) => (
							<AllowedRootRow
								key={root}
								t={t}
								root={root}
								onRemove={() => onChange(roots.filter((item) => item !== root))}
							/>
						))
					)}
				</ul>
				<Button
					type="button"
					variant="outline"
					size="sm"
					onClick={() => void addRoot()}
					className="mt-3 w-fit gap-2"
					data-testid="settings-mcp-allowed-roots-add"
				>
					<FolderSimplePlus size={15} />
					{t("settings.aiAgents.allowedRoots.add")}
				</Button>
			</SettingsGroupItem>
		</SettingsGroup>
	);
}

function AllowedRootRow({
	t,
	root,
	onRemove,
}: {
	t: Translate;
	root: string;
	onRemove: () => void;
}) {
	return (
		<li className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-1.5">
			<span className="min-w-0 truncate font-mono text-xs text-foreground" title={root}>
				{root}
			</span>
			<Button
				type="button"
				variant="ghost"
				size="icon-sm"
				onClick={onRemove}
				aria-label={t("settings.aiAgents.allowedRoots.remove", { path: root })}
			>
				<Trash2 size={15} />
			</Button>
		</li>
	);
}
