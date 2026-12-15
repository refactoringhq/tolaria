import { type IconProps, PushPin, X } from "@phosphor-icons/react";
import type { ComponentType } from "react";
import { Button } from "@/components/ui/button";
import type { AppLocale } from "../lib/i18n";
import { translate } from "../lib/i18n";
import type { SidebarSelection, VaultEntry, ViewFile } from "../types";
import { isSelectionActive } from "../utils/sidebarSelection";
import { buildTypeEntryMap } from "../utils/typeColors";
import { NoteTitleIcon } from "./NoteTitleIcon";
import { NavItem } from "./SidebarParts";
import { favoriteIconStyle } from "./sidebar/favoriteIcon";
import { SidebarViewIcon } from "./sidebar/SidebarViewIcon";
import { resolveViewAccent } from "./sidebar/viewAccent";

/** A pinned view keeps its filled icon in its own color, active or not. */
function pinnedViewIcon(view: ViewFile): ComponentType<IconProps> {
	const accent = resolveViewAccent(view.definition.color);
	return function PinnedViewIcon({ size = 16 }: IconProps) {
		const iconSize = typeof size === "number" ? size : 16;
		return (
			<SidebarViewIcon
				icon={view.definition.icon}
				accent={accent}
				filled
				size={iconSize}
			/>
		);
	};
}

/** A pinned favorite keeps its filled note icon in its own color, active or not. */
function pinnedFavoriteIcon(
	favorite: VaultEntry,
	entries: VaultEntry[],
): ComponentType<IconProps> {
	const { icon, color } = favoriteIconStyle(favorite, buildTypeEntryMap(entries));
	return function PinnedFavoriteIcon({ size = 16 }: IconProps) {
		const iconSize = typeof size === "number" ? size : 16;
		return <NoteTitleIcon icon={icon} color={color} weight="fill" size={iconSize} />;
	};
}

function PinnedUnpinButton({
	label,
	onUnpin,
}: {
	label: string;
	onUnpin?: () => void;
}) {
	return (
		<Button
			type="button"
			variant="ghost"
			size="icon-xs"
			aria-label={label}
			title={label}
			className="absolute right-[12.25px] top-1/2 z-10 h-5 w-5 -translate-y-1/2 p-0 opacity-0 group-hover/pinned:opacity-100 focus-visible:opacity-100"
			onClick={(event) => {
				event.stopPropagation();
				onUnpin?.();
			}}
		>
			<X size={14} />
		</Button>
	);
}

interface PinnedSidebarRowProps {
	testId: string;
	icon: ComponentType<IconProps>;
	label: string;
	isActive: boolean;
	unpinLabel: string;
	onClick: () => void;
	onUnpin?: () => void;
}

/** The pinned row above Inbox: the item icon, then a pin that turns into an unpin X on hover. */
function PinnedSidebarRow(props: PinnedSidebarRowProps) {
	return (
		<div
			className="group/pinned relative shrink-0"
			data-testid={props.testId}
			style={{ padding: "4px 6px" }}
		>
			<NavItem
				icon={props.icon}
				label={props.label}
				isActive={props.isActive}
				onClick={props.onClick}
				trailingAdornment={
					<span
						className="shrink-0 text-muted-foreground group-hover/pinned:opacity-0"
						aria-hidden="true"
					>
						<PushPin size={14} weight="fill" />
					</span>
				}
			/>
			<PinnedUnpinButton label={props.unpinLabel} onUnpin={props.onUnpin} />
		</div>
	);
}

function SidebarPinnedViewSlot({
	view,
	locale,
	selection,
	onSelect,
	onUnpin,
}: {
	view: ViewFile;
	locale: AppLocale;
	selection: SidebarSelection;
	onSelect: (selection: SidebarSelection) => void;
	onUnpin?: () => void;
}) {
	const viewSelection: SidebarSelection = {
		kind: "view",
		filename: view.filename,
		rootPath: view.rootPath,
	};
	return (
		<PinnedSidebarRow
			testId="pinned-view-slot"
			icon={pinnedViewIcon(view)}
			label={view.definition.name}
			isActive={isSelectionActive(selection, viewSelection)}
			unpinLabel={translate(locale, "sidebar.action.unpinView")}
			onClick={() => onSelect(viewSelection)}
			onUnpin={onUnpin}
		/>
	);
}

function SidebarPinnedFavoriteSlot({
	favorite,
	entries,
	locale,
	selection,
	onSelectFavorite,
	onUnpin,
}: {
	favorite: VaultEntry;
	entries: VaultEntry[];
	locale: AppLocale;
	selection: SidebarSelection;
	onSelectFavorite?: (entry: VaultEntry) => void;
	onUnpin?: () => void;
}) {
	return (
		<PinnedSidebarRow
			testId="pinned-favorite-slot"
			icon={pinnedFavoriteIcon(favorite, entries)}
			label={favorite.title}
			isActive={isSelectionActive(selection, { kind: "entity", entry: favorite })}
			unpinLabel={translate(locale, "sidebar.action.unpinFavorite")}
			onClick={() => onSelectFavorite?.(favorite)}
			onUnpin={onUnpin}
		/>
	);
}

/** The single pinned item above Inbox: a saved view or a favorite note. */
export function SidebarPinnedSlot({
	pinnedView,
	pinnedFavorite,
	entries,
	locale,
	selection,
	onSelect,
	onSelectFavorite,
	onUnpin,
}: {
	pinnedView?: ViewFile | null;
	pinnedFavorite?: VaultEntry | null;
	entries: VaultEntry[];
	locale: AppLocale;
	selection: SidebarSelection;
	onSelect: (selection: SidebarSelection) => void;
	onSelectFavorite?: (entry: VaultEntry) => void;
	onUnpin?: () => void;
}) {
	if (pinnedView) {
		return (
			<SidebarPinnedViewSlot
				view={pinnedView}
				locale={locale}
				selection={selection}
				onSelect={onSelect}
				onUnpin={onUnpin}
			/>
		);
	}
	if (!pinnedFavorite) return null;
	return (
		<SidebarPinnedFavoriteSlot
			favorite={pinnedFavorite}
			entries={entries}
			locale={locale}
			selection={selection}
			onSelectFavorite={onSelectFavorite}
			onUnpin={onUnpin}
		/>
	);
}
