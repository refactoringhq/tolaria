import {
	Article,
	Robot as Bot,
	Cube,
	Export,
	Flag,
	GitBranch,
	type IconProps,
	ListChecks,
	Palette,
	ArrowsClockwise as RefreshCw,
	ShieldCheck,
} from "@phosphor-icons/react";
import type { ComponentType } from "react";
import type { TranslationKey } from "../lib/i18n";
import { SETTINGS_SECTION_IDS } from "./settingsSectionIds";
import { Button } from "./ui/button";

interface SettingsBodyNavProps {
	t: (key: TranslationKey) => string;
	showGit?: boolean;
	showExport?: boolean;
	showFeatureFlags?: boolean;
}

interface SettingsNavItem {
	id: string;
	label: string;
	Icon: ComponentType<IconProps>;
}

type SettingsNavVisibility = Required<
	Pick<SettingsBodyNavProps, "showGit" | "showExport" | "showFeatureFlags">
>;

interface SettingsNavEntry {
	id: string;
	labelKey: TranslationKey;
	Icon: ComponentType<IconProps>;
	/** The visibility flag that hides this entry when false. */
	shownBy?: keyof SettingsNavVisibility;
}

const SETTINGS_NAV_ENTRIES: readonly SettingsNavEntry[] = [
	{
		id: SETTINGS_SECTION_IDS.sync,
		labelKey: "settings.sync.title",
		Icon: RefreshCw,
	},
	{
		id: SETTINGS_SECTION_IDS.workspaces,
		labelKey: "settings.workspaces.title",
		Icon: Cube,
	},
	{
		id: SETTINGS_SECTION_IDS.autogit,
		labelKey: "settings.autogit.title",
		Icon: GitBranch,
		shownBy: "showGit",
	},
	{
		id: SETTINGS_SECTION_IDS.appearance,
		labelKey: "settings.appearance.title",
		Icon: Palette,
	},
	{
		id: SETTINGS_SECTION_IDS.content,
		labelKey: "settings.vaultContent.title",
		Icon: Article,
	},
	{
		id: SETTINGS_SECTION_IDS.export,
		labelKey: "settings.export.title",
		Icon: Export,
		shownBy: "showExport",
	},
	{
		id: SETTINGS_SECTION_IDS.ai,
		labelKey: "settings.aiAgents.title",
		Icon: Bot,
	},
	{
		id: SETTINGS_SECTION_IDS.workflow,
		labelKey: "settings.workflow.title",
		Icon: ListChecks,
	},
	{
		id: SETTINGS_SECTION_IDS.privacy,
		labelKey: "settings.privacy.title",
		Icon: ShieldCheck,
	},
	{
		id: SETTINGS_SECTION_IDS.featureFlags,
		labelKey: "settings.featureFlags.title",
		Icon: Flag,
		shownBy: "showFeatureFlags",
	},
];

function settingsNavItems(
	t: SettingsBodyNavProps["t"],
	visibility: SettingsNavVisibility,
): SettingsNavItem[] {
	return SETTINGS_NAV_ENTRIES.filter(
		(entry) => !entry.shownBy || visibility[entry.shownBy],
	).map(({ id, labelKey, Icon }) => ({ id, label: t(labelKey), Icon }));
}

function scrollToSection(id: string): void {
	document
		.getElementById(id)
		?.scrollIntoView({ block: "start", behavior: "smooth" });
}

export function SettingsBodyNav({
	t,
	showGit = true,
	showExport = true,
	showFeatureFlags = false,
}: SettingsBodyNavProps) {
	const items = settingsNavItems(t, { showGit, showExport, showFeatureFlags });

	return (
		<div className="hidden w-64 shrink-0 border-r border-border px-3 py-4 md:block">
			<div className="sticky top-0 space-y-1.5">
				{items.map((item) => (
					<Button
						key={item.id}
						type="button"
						variant="ghost"
						size="sm"
						className="h-10 w-full justify-start gap-2.5 px-2.5 text-sm font-medium text-muted-foreground hover:text-foreground"
						onClick={() => scrollToSection(item.id)}
					>
						<item.Icon size={16} weight="regular" className="shrink-0" />
						<span className="truncate">{item.label}</span>
					</Button>
				))}
			</div>
		</div>
	);
}
