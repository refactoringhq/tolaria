import { Export, FolderSimple } from "@phosphor-icons/react";
import { pickFolder } from "../utils/vault-dialog";
import {
	SectionHeading,
	SettingsGroup,
	SettingsGroupItem,
} from "./SettingsControls";
import type { Translate } from "./settingsPanelModel";
import { Button } from "./ui/button";

interface ExportFolderSettingsProps {
	t: Translate;
	/** The folder set by the user; `null` means Downloads. */
	exportFolder: string | null;
	setExportFolder: (folder: string | null) => void;
	pickExportFolder?: (title: string) => Promise<string | null>;
}

/** Where Word and Textbundle exports are saved, like a browser's download location. */
export function ExportFolderSettings({
	t,
	exportFolder,
	setExportFolder,
	pickExportFolder = pickFolder,
}: ExportFolderSettingsProps) {
	const changeFolder = async () => {
		const picked = await pickExportFolder(t("settings.export.folder.pick"));
		if (picked) setExportFolder(picked);
	};

	return (
		<>
			<SectionHeading
				icon={<Export size={16} aria-hidden="true" />}
				title={t("settings.export.title")}
			/>
			<SettingsGroup>
				<SettingsGroupItem testId="settings-export-folder">
					<div className="space-y-1">
						<div className="text-sm font-medium text-foreground">
							{t("settings.export.folder.title")}
						</div>
						<div className="text-xs leading-5 text-muted-foreground">
							{t("settings.export.folder.description")}
						</div>
					</div>
					<ExportFolderLocation t={t} exportFolder={exportFolder} />
					<div className="mt-3 flex flex-wrap gap-2">
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => void changeFolder()}
							className="w-fit"
							data-testid="settings-export-folder-change"
						>
							{t("settings.export.folder.change")}
						</Button>
						{exportFolder ? (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={() => setExportFolder(null)}
								className="w-fit"
								data-testid="settings-export-folder-reset"
							>
								{t("settings.export.folder.useDownloads")}
							</Button>
						) : null}
					</div>
				</SettingsGroupItem>
			</SettingsGroup>
		</>
	);
}

function ExportFolderLocation({
	t,
	exportFolder,
}: Pick<ExportFolderSettingsProps, "t" | "exportFolder">) {
	const label = exportFolder ?? t("settings.export.folder.downloads");
	return (
		<div className="mt-3 flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5">
			<FolderSimple
				size={15}
				aria-hidden="true"
				className="shrink-0 text-muted-foreground"
			/>
			<span
				className="min-w-0 truncate font-mono text-xs text-foreground"
				title={label}
			>
				{label}
			</span>
		</div>
	);
}
