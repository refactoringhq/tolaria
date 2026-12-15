import { Plus, Trash as Trash2 } from "@phosphor-icons/react";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { type AppLocale, createTranslator } from "../lib/i18n";
import { trackEvent } from "../lib/telemetry";
import { isTauri, mockInvoke } from "../mock-tauri";
import { SettingsGroup, SettingsSwitchRow } from "./SettingsControls";
import type { VaultOption } from "./status-bar/types";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { TooltipProvider } from "./ui/tooltip";
import { WorkspaceSettingsRows } from "./WorkspaceSettingsRows";

function tauriCall<T>(
	command: string,
	args: Record<string, unknown> = {},
): Promise<T> {
	return isTauri() ? invoke<T>(command, args) : mockInvoke<T>(command, args);
}

function McpAllowedRoots({ locale }: { locale: AppLocale }) {
	const t = createTranslator(locale);
	const [roots, setRoots] = useState<string[]>([]);
	const [candidate, setCandidate] = useState("");
	const [error, setError] = useState("");

	useEffect(() => {
		let active = true;
		void tauriCall<string[]>("load_mcp_allowed_roots")
			.then((value) => {
				if (active) setRoots(value);
			})
			.catch(() => {
				if (active)
					setError(
						createTranslator(locale)(
							"settings.workspaces.allowedRootsLoadError",
						),
					);
			});
		return () => {
			active = false;
		};
	}, [locale]);

	async function save(nextRoots: string[]) {
		try {
			await tauriCall("save_mcp_allowed_roots", { roots: nextRoots });
			setRoots(nextRoots);
			setError("");
			trackEvent("mcp_allowed_roots_updated", { root_count: nextRoots.length });
		} catch (error) {
			void error;
			setError(t("settings.workspaces.allowedRootsSaveError"));
		}
	}

	return (
		<div
			className="space-y-2 border-t border-border pt-3"
			data-testid="mcp-allowed-roots"
		>
			<div>
				<div className="text-sm font-medium">
					{t("settings.workspaces.allowedRootsTitle")}
				</div>
				<p className="text-xs text-muted-foreground">
					{t("settings.workspaces.allowedRootsDescription")}
				</p>
			</div>
			{roots.map((root) => (
				<div
					className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
					key={root}
				>
					<code className="min-w-0 break-all text-xs">{root}</code>
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						aria-label={t("settings.workspaces.removeAllowedRoot", { root })}
						onClick={() => void save(roots.filter((item) => item !== root))}
					>
						<Trash2 size={15} />
					</Button>
				</div>
			))}
			<form
				className="flex gap-2"
				onSubmit={(event) => {
					event.preventDefault();
					const root = candidate.trim();
					if (!root || roots.includes(root)) return;
					void save([...roots, root]);
					setCandidate("");
				}}
			>
				<Input
					aria-label={t("settings.workspaces.allowedRootPath")}
					placeholder={t("settings.workspaces.allowedRootPlaceholder")}
					value={candidate}
					onChange={(event) => setCandidate(event.target.value)}
				/>
				<Button type="submit" variant="secondary" disabled={!candidate.trim()}>
					<Plus size={15} />
					{t("settings.workspaces.addAllowedRoot")}
				</Button>
			</form>
			{error && (
				<p role="alert" className="text-xs text-destructive">
					{error}
				</p>
			)}
		</div>
	);
}

interface WorkspaceSettingsSectionProps {
	defaultWorkspacePath?: string | null;
	enabled: boolean;
	locale: AppLocale;
	onEnabledChange: (enabled: boolean) => void;
	onRemoveVault?: (path: string) => void;
	onReorderVaults?: (orderedPaths: string[]) => void;
	onSetDefaultWorkspace?: (path: string) => void;
	onUpdateWorkspaceIdentity?: (
		path: string,
		patch: Partial<VaultOption>,
	) => void;
	vaults: VaultOption[];
}

export function WorkspaceSettingsSection(
	options: WorkspaceSettingsSectionProps,
) {
	const {
		defaultWorkspacePath,
		enabled,
		locale,
		onEnabledChange,
		onRemoveVault,
		onReorderVaults,
		onSetDefaultWorkspace,
		onUpdateWorkspaceIdentity,
		vaults,
	} = options;
	const t = createTranslator(locale);

	return (
		<TooltipProvider>
			<SettingsGroup>
				<SettingsSwitchRow
					label={t("settings.workspaces.enable")}
					description={t("settings.workspaces.enableDescription")}
					checked={enabled}
					onChange={onEnabledChange}
					testId="settings-multi-workspace-enabled"
				/>
				{enabled && (
					<WorkspaceSettingsRows
						defaultWorkspacePath={defaultWorkspacePath}
						locale={locale}
						onRemoveVault={onRemoveVault}
						onReorderVaults={onReorderVaults}
						onSetDefaultWorkspace={onSetDefaultWorkspace}
						onUpdateWorkspaceIdentity={onUpdateWorkspaceIdentity}
						vaults={vaults}
					/>
				)}
				<McpAllowedRoots locale={locale} />
			</SettingsGroup>
		</TooltipProvider>
	);
}
